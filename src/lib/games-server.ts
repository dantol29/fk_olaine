import "server-only";
import { cache } from "react";
import { isNull, and, eq, gt, gte, inArray, or } from "drizzle-orm";

import { db } from "@/db/client";
import { games as gamesTable, leagueSources, teams as teamsTable } from "@/db/queries";
import { fixtureFields, fixtureResult } from "@/db/public-fixtures";
import { toDateKey } from "@/lib/calendar";
import { resolveClubLogos } from "@/lib/club-logos";
import { colorFor, initialsFor, MONTHS, type Team, type UpcomingGame } from "@/lib/games";

function teamDisplay(name: string, logo: string | null): Team {
  return logo ? { name, logo } : { name, initials: initialsFor(name), color: colorFor(name) };
}

const WEEKDAY_ABBR: Record<string, string> = {
  pirmdiena: "PIRMD.",
  otrdiena: "OTRD.",
  trešdiena: "TREŠD.",
  ceturtdiena: "CETURTD.",
  piektdiena: "PIEKTD.",
  sestdiena: "SESTD.",
  svētdiena: "SVĒTD.",
};

function weekdayAbbrFor(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
  const weekday = new Intl.DateTimeFormat("lv-LV", {
    timeZone: "Europe/Riga",
    weekday: "long",
  })
    .format(noonUtc)
    .toLowerCase();
  return WEEKDAY_ABBR[weekday] ?? "";
}

export type HeaderMatch = {
  home: Team;
  away: Team;
  label: string;
  date: string;
  time: string;
  venue: string;
};

export const getNextMatch = cache(async function getNextMatch(): Promise<HeaderMatch | null> {
  try {
    const now = new Date();
    const today = toDateKey(now);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Riga",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(now);
    const [game] = await db
      .select({
        ourSide: gamesTable.ourSide,
        opponentLogo: gamesTable.opponentLogo,
        home: gamesTable.homeTeam,
        away: gamesTable.awayTeam,
        date: gamesTable.date,
        time: gamesTable.startTime,
        team: teamsTable.publicName,
        venue: gamesTable.location,
      })
      .from(gamesTable)
      .innerJoin(teamsTable, eq(gamesTable.teamId, teamsTable.id))
      .where(
        and(
          eq(teamsTable.isActive, true),
          eq(gamesTable.currentSeason, 1),
          isNull(gamesTable.homeScore),
          eq(gamesTable.status, "normal"),
          or(gt(gamesTable.date, today), and(eq(gamesTable.date, today), gte(gamesTable.startTime, time))),
        ),
      )
      .orderBy(gamesTable.date, gamesTable.startTime)
      .limit(1);
    if (!game) return null;
    const [, month, day] = game.date.split("-");
    const displayDate = `${Number(day)}. ${["jan", "feb", "mar", "apr", "mai", "jūn", "jūl", "aug", "sep", "okt", "nov", "dec"][Number(month) - 1]}`;
    const logos = await resolveClubLogos([game.home, game.away]);
    return {
      home: teamDisplay(
        game.home,
        (game.ourSide === "away" ? game.opponentLogo : null) ?? logos.get(game.home) ?? null,
      ),
      away: teamDisplay(
        game.away,
        (game.ourSide === "home" ? game.opponentLogo : null) ?? logos.get(game.away) ?? null,
      ),
      date: displayDate,
      time: game.time,
      venue: game.venue,
      label: `${game.home} – ${game.away} (${game.team}) · ${day}.${month}. ${game.time}`,
    };
  } catch {
    return null;
  }
});

/** The club's own upcoming games, pulled straight from the `games` DB table.
 *  Shared by the homepage showcase and the article "Nākamā spēle" widget so
 *  both stay in sync with the same real data. Server-only: never import this
 *  from a "use client" component — it touches the DB client. */
export const getUpcomingGamesFromDb = cache(async function getUpcomingGamesFromDb(
  limit: number,
): Promise<UpcomingGame[]> {
  try {
    const todayKey = toDateKey(new Date());
    const rows = await db
      .select({
        id: gamesTable.id,
        date: gamesTable.date,
        startTime: gamesTable.startTime,
        league: gamesTable.league,
        homeTeam: gamesTable.homeTeam,
        awayTeam: gamesTable.awayTeam,
        location: gamesTable.location,
        ourSide: gamesTable.ourSide,
        opponentLogo: gamesTable.opponentLogo,
      })
      .from(gamesTable)
      .innerJoin(teamsTable, eq(teamsTable.id, gamesTable.teamId))
      .where(
        and(
          eq(teamsTable.isActive, true),
          eq(gamesTable.currentSeason, 1),
          isNull(gamesTable.homeScore),
          eq(gamesTable.status, "normal"),
          gte(gamesTable.date, todayKey),
        ),
      )
      .orderBy(gamesTable.date, gamesTable.startTime)
      .limit(limit);

    const logos = await resolveClubLogos(rows.flatMap((row) => [row.homeTeam, row.awayTeam]));

    return rows.map((row) => {
      const [year, month, day] = row.date.split("-").map(Number);
      return {
        id: row.id,
        day: String(day).padStart(2, "0"),
        month: MONTHS[month - 1] ?? "",
        year: String(year),
        weekday: weekdayAbbrFor(row.date),
        time: row.startTime,
        league: row.league ?? "Draudzības spēle",
        home: teamDisplay(
          row.homeTeam,
          (row.ourSide === "away" ? row.opponentLogo : null) ?? logos.get(row.homeTeam) ?? null,
        ),
        away: teamDisplay(
          row.awayTeam,
          (row.ourSide === "home" ? row.opponentLogo : null) ?? logos.get(row.awayTeam) ?? null,
        ),
        venue: row.location,
      };
    });
  } catch {
    return [];
  }
});

export type GameListItem = UpcomingGame & {
  teamId: number;
  seasonId: number;
  seasonName: string;
  sportName: string;
  currentSeason: boolean;
  isScoreless: boolean;
  technical: boolean;
  extraTime: boolean;
  homePenalties: number | null;
  awayPenalties: number | null;
  round: string | null;
  attendance: number | null;
  ourSide?: "home" | "away" | null;
  leagueSourceId?: number | null;
  endTime?: string;
  fixturesUrl?: string | null;
  homeScore?: number | null;
  awayScore?: number | null;
  /** Which of the club's own teams plays this fixture (e.g. "U14", "Sieviešu 1"). */
  teamName: string;
  /** "YYYY-MM-DD" — used for calendar-grid placement. */
  rawDate: string;
  isPast: boolean;
};

/** Every game on file — upcoming and past — for the public /speles listing.
 *  Server-only: never import this from a "use client" component. */
export const getAllGamesFromDb = cache(async function getAllGamesFromDb(
  id?: number,
): Promise<GameListItem[]> {
  try {
    const todayKey = toDateKey(new Date());
    const rows = await db
      .select({
        id: gamesTable.id,
        ourSide: gamesTable.ourSide,
        teamId: gamesTable.teamId,
        leagueSourceId: gamesTable.leagueSourceId,
        homeTeam: gamesTable.homeTeam,
        awayTeam: gamesTable.awayTeam,
        homeScore: gamesTable.homeScore,
        awayScore: gamesTable.awayScore,
        date: gamesTable.date,
        startTime: gamesTable.startTime,
        endTime: gamesTable.endTime,
        location: gamesTable.location,
        league: gamesTable.league,
        teamName: teamsTable.publicName,
        ...fixtureFields,
      })
      .from(gamesTable)
      .innerJoin(teamsTable, eq(gamesTable.teamId, teamsTable.id))
      .where(
        and(
          id === undefined ? undefined : eq(gamesTable.id, id),
          eq(teamsTable.isActive, true),
          inArray(gamesTable.status, ["normal", "technical"]),
        ),
      )
      .orderBy(gamesTable.date, gamesTable.startTime);

    const [logos, sources] = await Promise.all([
      resolveClubLogos(rows.flatMap((row) => [row.homeTeam, row.awayTeam])),
      rows.length > 0
        ? db
            .select({
              id: leagueSources.id,
              teamId: leagueSources.teamId,
              label: leagueSources.label,
              url: leagueSources.url,
            })
            .from(leagueSources)
            .where(inArray(leagueSources.teamId, [...new Set(rows.map((row) => row.teamId))]))
        : Promise.resolve([]),
    ]);

    return rows.map((row) => {
      const [year, month, day] = row.date.split("-").map(Number);
      const teamSources = sources.filter((source) => source.teamId === row.teamId);
      const source = teamSources.find((source) => source.id === row.leagueSourceId);
      return {
        id: row.id,
        ourSide: row.ourSide,
        day: String(day).padStart(2, "0"),
        month: MONTHS[month - 1] ?? "",
        year: String(year),
        weekday: weekdayAbbrFor(row.date),
        time: row.startTime,
        endTime: row.endTime,
        leagueSourceId: row.leagueSourceId,
        fixturesUrl: source?.url ?? null,
        ...fixtureResult(row),
        league: source?.label ?? row.league ?? "Draudzības spēle",
        home: teamDisplay(
          row.homeTeam,
          (row.ourSide === "away" ? row.opponentLogo : null) ?? logos.get(row.homeTeam) ?? null,
        ),
        away: teamDisplay(
          row.awayTeam,
          (row.ourSide === "home" ? row.opponentLogo : null) ?? logos.get(row.awayTeam) ?? null,
        ),
        venue: row.location,
        teamName: row.teamName,
        rawDate: row.date,
        isPast: row.status === "technical" || row.homeScore !== null || row.date < todayKey,
      };
    });
  } catch {
    return [];
  }
});
