import { importGames } from "@/db/competitions";
import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";

import { db } from "@/db/client";
import { games } from "@/db/queries";
import { backfillClubLogos } from "@/lib/club-logos";
import { desc, isNotNull, lt } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { proposeSchedule, refreshReport, trackedHtml } from "@/db/sync";
import { parseFixturesHtml, type ScrapedFixture } from "@/lib/fixtures";
import { updateFixtureScores } from "@/lib/fixture-scores";
import { isOlaine } from "@/lib/games";

function addMinutes(time: string, minutes: number): string {
  const [hour, minute] = time.split(":").map(Number);
  const total = hour * 60 + minute + minutes;
  const wrappedHour = Math.floor(total / 60) % 24;
  const remMinute = total % 60;
  return `${String(wrappedHour).padStart(2, "0")}:${String(remMinute).padStart(2, "0")}`;
}

export type ReviewNeededGame = {
  date: string;
  homeTeam: string;
  awayTeam: string;
  oldStartTime: string;
  newStartTime: string;
  oldLocation: string;
  newLocation: string;
};

type Source = { id: number; teamId: number; label: string; url: string };
export async function syncLeagueSource(source: Source, runId: number, user: number | null = null) {
  const fixtures = parseFixturesHtml(await trackedHtml(runId, source.id, source.url, "list"), source.url);
  const result = await syncFixtures(source, fixtures, user);
  const reports = await db
    .select({ id: s.gameSources.id })
    .from(s.gameSources)
    .innerJoin(s.games, eq(s.games.id, s.gameSources.gameId))
    .leftJoin(s.opponentProtocols, eq(s.opponentProtocols.gameSourceId, s.gameSources.id))
    .where(
      and(
        eq(s.gameSources.sourceId, source.id),
        isNotNull(s.gameSources.url),
        isNotNull(s.games.homeScore),
        isNull(s.opponentProtocols.readAt),
        or(isNull(s.opponentProtocols.triedAt), lt(s.opponentProtocols.triedAt, Date.now() - 86400000)),
      ),
    )
    .orderBy(desc(s.games.date))
    .limit(3);
  for (const link of reports) {
    try {
      await refreshReport(link.id, runId, user);
    } catch {
      /* The report has its own request and attempt history. */
    }
  }
  return result;
}
export async function syncFixtures(
  source: Source,
  fixtures: ScrapedFixture[],
  user: number | null = null,
): Promise<{ imported: number; updatedScores: number; reviewNeeded: ReviewNeededGame[]; error?: string }> {
  const links = await db.select().from(s.gameSources).where(eq(s.gameSources.sourceId, source.id));
  const ignored = new Set(
    (await db.select().from(s.syncIgnoredGames).where(eq(s.syncIgnoredGames.sourceType, "lff"))).map(
      (i) => i.externalId,
    ),
  );
  const candidates = fixtures.filter(
    (f) =>
      f.time !== null &&
      isOlaine(f.home) !== isOlaine(f.away) &&
      (!f.externalId || !ignored.has(f.externalId)),
  );
  if (!candidates.length)
    return {
      imported: 0,
      updatedScores: 0,
      reviewNeeded: [],
      error: fixtures.some((f) => f.externalId && ignored.has(f.externalId))
        ? undefined
        : "Nav atpazītu FK Olaine spēļu.",
    };
  const scrapedLogos = new Map<string, string>();
  for (const fixture of candidates) {
    if (fixture.homeLogo) scrapedLogos.set(fixture.home, fixture.homeLogo);
    if (fixture.awayLogo) scrapedLogos.set(fixture.away, fixture.awayLogo);
  }
  await backfillClubLogos(scrapedLogos);

  const existingGames = await db
    .select({
      id: games.id,
      date: games.date,
      homeTeam: games.homeTeam,
      awayTeam: games.awayTeam,
      startTime: games.startTime,
      location: games.location,
    })
    .from(games)
    .where(
      and(
        eq(games.teamId, source.teamId),
        eq(games.source, "lff"),
        or(eq(games.leagueSourceId, source.id), isNull(games.leagueSourceId)),
      ),
    );
  const existingByKey = new Map(existingGames.map((g) => [`${g.date}|${g.homeTeam}|${g.awayTeam}`, g]));

  const byId = new Map(existingGames.map((g) => [g.id, g]));
  const external = new Map(links.filter((l) => l.externalId).map((l) => [l.externalId, byId.get(l.gameId)]));
  const existingFor = (f: ScrapedFixture) =>
    (f.externalId && external.get(f.externalId)) || existingByKey.get([f.date, f.home, f.away].join("|"));
  const newFixtures = candidates.filter((f) => !existingFor(f));
  let imported = 0;
  if (newFixtures.length > 0) {
    imported = await importGames(
      newFixtures.map((fixture) => {
        const startTime = fixture.time as string; // guaranteed by the candidates filter above
        return {
          externalId: fixture.externalId,
          protocolUrl: fixture.protocolUrl,
          teamId: source.teamId,
          leagueSourceId: source.id,
          homeTeam: fixture.home,
          awayTeam: fixture.away,
          homeScore: fixture.homeScore,
          awayScore: fixture.awayScore,
          date: fixture.date,
          startTime,
          endTime: addMinutes(startTime, 90),
          location: fixture.stadium || "Nav norādīts",
          source: "lff" as const,
          league: source.label,
          createdAt: Date.now(),
        };
      }),
      user,
    );
  }

  const reviewNeeded: ReviewNeededGame[] = [];
  for (const fixture of candidates) {
    const existing = existingFor(fixture);
    if (!existing) continue;
    const newLocation = fixture.stadium || "Nav norādīts";
    const link = links.find((l) => l.gameId === existing.id);
    if (!link) continue;
    await db
      .update(s.gameSources)
      .set({
        externalId: fixture.externalId ?? link.externalId,
        url: fixture.protocolUrl ?? link.url,
        lastSeenAt: Date.now(),
      })
      .where(eq(s.gameSources.id, link.id));
    if (
      !(await proposeSchedule(source.id, existing.id, existing, {
        date: fixture.date,
        startTime: fixture.time!,
        location: newLocation,
      }))
    )
      continue;
    reviewNeeded.push({
      date: fixture.date,
      homeTeam: fixture.home,
      awayTeam: fixture.away,
      oldStartTime: existing.startTime,
      newStartTime: fixture.time as string,
      oldLocation: existing.location,
      newLocation,
    });
  }

  const updatedScores = await updateFixtureScores(source.teamId, source.id, candidates, user);
  return { imported, updatedScores, reviewNeeded };
}
