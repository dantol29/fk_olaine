import { audit } from "@/db/audit";
import { games as matches, gameSources } from "@olaine/database/schema";
import { and, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { games } from "@/db/queries";
import type { ScrapedFixture } from "@/lib/fixtures";

/** Update known LFF results without changing manually entered games or
 * erasing a result when the source temporarily has no score. */
export async function updateFixtureScores(
  teamId: number,
  sourceId: number,
  fixtures: ScrapedFixture[],
  user: number | null = null,
) {
  const existing = await db
    .select()
    .from(games)
    .where(and(eq(games.teamId, teamId), eq(games.source, "lff"), eq(games.leagueSourceId, sourceId)));
  const byMatch = new Map(existing.map((game) => [`${game.date}|${game.homeTeam}|${game.awayTeam}`, game]));
  const links = await db.select().from(gameSources).where(eq(gameSources.sourceId, sourceId));
  const byId = new Map(
    links.filter((l) => l.externalId).map((l) => [l.externalId, existing.find((g) => g.id === l.gameId)]),
  );
  let updated = 0;
  for (const fixture of fixtures) {
    if (fixture.homeScore === null || fixture.awayScore === null) continue;
    const game =
      (fixture.externalId && byId.get(fixture.externalId)) ||
      byMatch.get(`${fixture.date}|${fixture.home}|${fixture.away}`);
    if (!game || (game.homeScore === fixture.homeScore && game.awayScore === fixture.awayScore)) continue;
    if (game.status !== "normal" || game.isScoreless) continue;
    const values = { homeScore: fixture.homeScore, awayScore: fixture.awayScore };
    await db.transaction(async (tx) => {
      await tx.update(matches).set(values).where(eq(matches.id, game.id));
      await audit(
        tx,
        user,
        "games",
        game.id,
        "update",
        { homeScore: game.homeScore, awayScore: game.awayScore },
        values,
        sourceId,
      );
    });
    updated++;
  }
  return updated;
}
