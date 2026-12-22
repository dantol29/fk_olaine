import { eq, and } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { db, type Transaction } from "./client";
import { audit } from "./audit";
export class EntryError extends Error {}
export async function registerEntry(user: number, id: number, data: FormData) {
  const name = String(data.get("name") ?? "").trim(),
    championshipId = Number(data.get("championship")),
    teamId = Number(data.get("team"));
  if (!name || name.length > 150) throw new EntryError("Ievadi pieteikuma nosaukumu.");
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(s.entries).where(eq(s.entries.id, id));
    if (id && !before) throw new EntryError("Pieteikums nav atrasts.");
    if (!id) {
      const [match] = await tx
        .select({ id: s.teams.id })
        .from(s.teams)
        .innerJoin(s.seasons, eq(s.teams.sportId, s.seasons.sportId))
        .innerJoin(s.championships, eq(s.championships.seasonId, s.seasons.id))
        .where(and(eq(s.teams.id, teamId), eq(s.championships.id, championshipId)));
      if (!match) throw new EntryError("Sacensībām un komandai jābūt vienā sporta veidā.");
      const [linked] = await tx
        .select()
        .from(s.entryTeams)
        .innerJoin(s.entries, eq(s.entries.id, s.entryTeams.entryId))
        .where(and(eq(s.entryTeams.teamId, teamId), eq(s.entries.championshipId, championshipId)));
      if (linked) throw new EntryError("Komanda jau ir pieteikta šīm sacensībām.");
    }
    const [entry] = id
      ? await tx.update(s.entries).set({ name }).where(eq(s.entries.id, id)).returning()
      : await tx.insert(s.entries).values({ championshipId, name, createdAt: Date.now() }).returning();
    if (!id) await tx.insert(s.entryTeams).values({ entryId: entry.id, teamId });
    await audit(
      tx,
      user,
      "entries",
      entry.id,
      id ? "update" : "create",
      before,
      id ? entry : { ...entry, teamId },
    );
    return entry.id;
  });
}
async function candidates(tx: Transaction, entryId: number) {
  return tx
    .select({
      playerId: s.teamRosters.playerId,
      number: s.teamRosters.number,
      position: s.teamRosters.position,
    })
    .from(s.teamRosters)
    .innerJoin(s.entryTeams, eq(s.entryTeams.teamId, s.teamRosters.teamId))
    .innerJoin(s.entries, eq(s.entries.id, s.entryTeams.entryId))
    .innerJoin(
      s.championships,
      and(
        eq(s.championships.id, s.entries.championshipId),
        eq(s.championships.seasonId, s.teamRosters.seasonId),
      ),
    )
    .where(and(eq(s.entries.id, entryId), eq(s.teamRosters.hasLeft, false)));
}
export async function changeRegistration(
  user: number,
  entryId: number,
  mode: "save" | "copy" | "remove" | "delete",
  data: FormData,
) {
  await db.transaction(async (tx) => {
    const [entry] = await tx.select().from(s.entries).where(eq(s.entries.id, entryId));
    if (!entry) throw new EntryError("Pieteikums nav atrasts.");
    const current = await tx.select().from(s.entryRosters).where(eq(s.entryRosters.entryId, entryId));
    if (mode === "delete") {
      if (current.length) throw new EntryError("Vispirms noņem spēlētājus no pieteikuma.");
      await tx.delete(s.entries).where(eq(s.entries.id, entryId));
      await audit(tx, user, "entries", entryId, "delete", entry);
      return;
    }
    const playerId = Number(data.get("player"));
    const existing = current.find((r) => r.playerId === playerId);
    if (mode === "remove") {
      if (!existing) throw new EntryError("Spēlētājs nav pieteikts.");
      await tx.delete(s.entryRosters).where(eq(s.entryRosters.id, existing.id));
      await audit(tx, user, "entry_rosters", existing.id, "delete", existing);
      return;
    }
    const eligible = await candidates(tx, entryId);
    const number = data.get("number") ? Number(data.get("number")) : null,
      position = String(data.get("position") ?? "").trim() || null;
    if (
      (number !== null && (!Number.isInteger(number) || number < 0 || number > 999)) ||
      (position && position.length > 80)
    )
      throw new EntryError("Pārbaudi numuru un pozīciju.");
    if (mode === "save" && !existing && !eligible.some((p) => p.playerId === playerId))
      throw new EntryError("Izvēlies spēlētāju no sezonas sastāva.");
    const rows =
      mode === "copy"
        ? eligible.filter((p) => !current.some((c) => c.playerId === p.playerId))
        : [{ playerId, number, position }];
    for (const row of rows) {
      const [saved] = await tx
        .insert(s.entryRosters)
        .values({ ...row, entryId, createdAt: Date.now() })
        .onConflictDoUpdate({
          target: [s.entryRosters.entryId, s.entryRosters.playerId],
          set: { number: row.number, position: row.position },
        })
        .returning();
      await audit(tx, user, "entry_rosters", saved.id, existing ? "update" : "create", existing, saved);
    }
  });
}
