import { and, eq } from "drizzle-orm";
import { db } from "./client";
import * as s from "@olaine/database/schema";

import { audit } from "./audit";
export function createSeason(
  sportId: number,
  name: string,
  copy: boolean,
  newSport?: string,
  actor?: number,
) {
  return db.transaction(async (tx) => {
    const createdAt = Date.now();
    if (newSport) {
      const [row] = await tx
        .insert(s.sports)
        .values({
          key: newSport === "Telpu futbols" ? "futsal" : crypto.randomUUID(),
          name: newSport,
          createdAt,
        })
        .returning();
      sportId = row.id;
    }
    const [sport] = await tx.select().from(s.sports).where(eq(s.sports.id, sportId));
    if (!sport || !name.trim()) throw new Error("Invalid season");
    const [season] = await tx.insert(s.seasons).values({ sportId, name, createdAt }).returning();
    if (copy && sport.currentSeasonId) {
      const previous = await tx
        .select()
        .from(s.teamRosters)
        .where(and(eq(s.teamRosters.seasonId, sport.currentSeasonId), eq(s.teamRosters.hasLeft, false)));
      for (const { playerId, teamId, number, position, photoId } of previous) {
        await tx
          .insert(s.teamRosters)
          .values({ playerId, teamId, number, position, photoId, seasonId: season.id, createdAt });
      }
    }
    if (!sport.currentSeasonId)
      await tx.update(s.sports).set({ currentSeasonId: season.id }).where(eq(s.sports.id, sportId));
    if (actor) await audit(tx, actor, "seasons", season.id, "create", null, season);
    return season.id;
  });
}
export async function activateSeason(id: number, actor?: number) {
  await db.transaction(async (tx) => {
    const [season] = await tx.select().from(s.seasons).where(eq(s.seasons.id, id));
    if (!season) throw new Error("Missing season");
    const [before] = await tx.select().from(s.sports).where(eq(s.sports.id, season.sportId));
    if (actor)
      await audit(
        tx,
        actor,
        "sports",
        season.sportId,
        "update",
        { currentSeasonId: before.currentSeasonId },
        { currentSeasonId: id },
      );
    await tx.update(s.sports).set({ currentSeasonId: id }).where(eq(s.sports.id, season.sportId));
  });
}
