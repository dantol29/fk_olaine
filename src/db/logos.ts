import { and, eq } from "drizzle-orm";
import { db } from "./client";
import { photo } from "./content";
import { opponents, opponentAliases, photos, sports } from "@olaine/database/schema";

export async function listLogos(id?: number) {
  const rows = await db
    .select({ id: opponents.id, name: opponents.name, logoUrl: photos.url })
    .from(opponents)
    .innerJoin(photos, eq(photos.id, opponents.logoPhotoId))
    .where(id === undefined ? undefined : eq(opponents.id, id))
    .orderBy(opponents.id);
  const aliases = await db.select().from(opponentAliases).where(eq(opponentAliases.kind, "name"));
  return rows.map(({ id, name, logoUrl }) => ({
    id,
    logoUrl,
    names: [
      { name },
      ...aliases.filter((a) => a.ownerId === id && a.value !== name).map((a) => ({ name: a.value })),
    ],
  }));
}
export async function saveLogo(names: string[], url?: string, id?: number, onlyMissing = false) {
  await db.transaction(async (tx) => {
    const createdAt = Date.now();
    const [sport] = await tx.select().from(sports).where(eq(sports.key, "football"));
    const [existing] = await tx
      .select()
      .from(opponents)
      .where(
        id === undefined
          ? and(eq(opponents.sportId, sport.id), eq(opponents.name, names[0]))
          : eq(opponents.id, id),
      );
    if (onlyMissing && existing?.logoPhotoId) return;
    const logoPhotoId = url ? await photo(tx, url) : existing?.logoPhotoId;
    if (!logoPhotoId) throw new Error("Missing logo");
    let ownerId = existing?.id;
    if (existing) {
      await tx.update(opponents).set({ logoPhotoId }).where(eq(opponents.id, existing.id));
      if (id !== undefined)
        await tx
          .delete(opponentAliases)
          .where(and(eq(opponentAliases.ownerId, existing.id), eq(opponentAliases.kind, "name")));
    } else {
      const [added] = await tx
        .insert(opponents)
        .values({ sportId: sport.id, name: names[0], logoPhotoId, createdAt })
        .returning();
      ownerId = added.id;
    }
    for (const value of names)
      if (value !== (existing?.name ?? names[0]))
        await tx
          .insert(opponentAliases)
          .values({ ownerId: ownerId!, kind: "name", value, createdAt })
          .onConflictDoNothing();
  });
}
export async function clearLogo(id: number) {
  await db.update(opponents).set({ logoPhotoId: null }).where(eq(opponents.id, id));
}
