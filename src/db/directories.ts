import { and, eq, inArray, ne } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { db, type Transaction } from "./client";
import { audit } from "./audit";
export type Directory = "venue" | "opponent";
export class DirectoryError extends Error {}
export async function resolveVenue(tx: Transaction, name: string) {
  const [match] = await tx
    .select({ id: s.venueAliases.ownerId })
    .from(s.venueAliases)
    .where(and(eq(s.venueAliases.kind, "name"), eq(s.venueAliases.value, name)));
  return match?.id;
}
export async function resolveOpponent(tx: Transaction, sportId: number, name: string) {
  const [match] = await tx
    .select({ id: s.opponents.id })
    .from(s.opponents)
    .innerJoin(s.opponentAliases, eq(s.opponentAliases.ownerId, s.opponents.id))
    .where(
      and(
        eq(s.opponents.sportId, sportId),
        eq(s.opponentAliases.kind, "name"),
        eq(s.opponentAliases.value, name),
      ),
    );
  return match?.id;
}
export async function editDirectory(
  actor: number,
  kind: Directory,
  id: number,
  remove: boolean,
  data: FormData,
) {
  const venue = kind === "venue";
  const table = venue ? s.venues : s.opponents,
    aliases = venue ? s.venueAliases : s.opponentAliases,
    key = venue ? "venues" : "opponents";
  const field = (k: string) => String(data.get(k) ?? "").trim();
  const name = field("name"),
    address = field("address") || null,
    sportId = Number(field("sportId"));
  const names = [
    ...new Set(
      field("aliases")
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter((x) => x && x !== name),
    ),
  ];
  if (!remove && (!name || name.length > 200 || names.length > 100 || names.some((n) => n.length > 200)))
    throw new DirectoryError("Pārbaudi nosaukumu un citus nosaukumus.");
  await db.transaction(async (tx) => {
    const [old] = await tx.select().from(table).where(eq(table.id, id));
    if (id && !old) throw new DirectoryError("Ieraksts nav atrasts.");
    const aliasWhere = and(eq(aliases.ownerId, id), eq(aliases.kind, "name"));
    const prior = await tx.select().from(aliases).where(aliasWhere);
    const before = old ? { ...old, aliases: prior.map((a) => a.value) } : undefined;
    if (remove) {
      await tx.delete(table).where(eq(table.id, id));
      await audit(tx, actor, key, id, "delete", before);
      return;
    }
    const check = [name, ...names];
    const conflict = venue
      ? await tx
          .select({ id: s.venues.id })
          .from(s.venues)
          .where(and(ne(s.venues.id, id), inArray(s.venues.name, check)))
      : await tx
          .select({ id: s.opponents.id })
          .from(s.opponents)
          .where(
            and(eq(s.opponents.sportId, sportId), ne(s.opponents.id, id), inArray(s.opponents.name, check)),
          );
    const clashes = await tx
      .select({ id: aliases.ownerId })
      .from(aliases)
      .where(
        and(
          eq(aliases.kind, "name"),
          ne(aliases.ownerId, id),
          inArray(aliases.value, check),
          venue
            ? undefined
            : inArray(
                aliases.ownerId,
                tx.select({ id: s.opponents.id }).from(s.opponents).where(eq(s.opponents.sportId, sportId)),
              ),
        ),
      );
    if (conflict.length || clashes.length)
      throw new DirectoryError("Nosaukums jau piesaistīts citam ierakstam.");
    const createdAt = Date.now();
    const [saved] = venue
      ? id
        ? await tx.update(s.venues).set({ name, address }).where(eq(s.venues.id, id)).returning()
        : await tx.insert(s.venues).values({ name, address, createdAt }).returning()
      : id
        ? await tx
            .update(s.opponents)
            .set({ name })
            .where(and(eq(s.opponents.id, id), eq(s.opponents.sportId, sportId)))
            .returning()
        : await tx.insert(s.opponents).values({ name, sportId, createdAt }).returning();
    if (!saved) throw new DirectoryError("Nepareizs sporta veids.");
    if (id) await tx.delete(aliases).where(aliasWhere);
    for (const value of names)
      await tx.insert(aliases).values({ kind: "name", ownerId: saved.id, value, createdAt });
    await audit(tx, actor, key, saved.id, id ? "update" : "create", before, { ...saved, aliases: names });
  });
}
