import { db } from "@/db/client";
import { fixtureFields, fixtureResult } from "@/db/public-fixtures";
import { publicTrainings, listTrainings } from "@/db/queries";
import { and, inArray, eq, gte, lte, sql } from "drizzle-orm";

import { events, games, leagueSources, teams } from "@/db/queries";
import { events as trainings } from "@olaine/database/schema";
import { resolveClubLogos } from "@/lib/club-logos";
import { eventPath, formatEventSpan, splitIntoDays } from "@/lib/events";
import { getTeamsByEvent } from "@/lib/events-server";
import type { GameListItem } from "@/lib/games-server";
import type { TrainingListItem } from "@/lib/trainings-server";

export type CalendarEvent = {
  uid: string;
  title: string;
  location: string | null;
  allDay: boolean;
  start: Date;
  end: Date;
  /** Riga-local calendar date, e.g. "2026-09-07" — timezone-safe grouping key. */
  dateKey: string;
  weekdayLabel: string;
  dateLabel: string;
  timeLabel: string | null;
  dayLabel: string;
  monthLabel: string;
  /** What kind of event this is, for at-a-glance color/icon coding. */
  eventType: "game" | "training" | "other";
  /** Which of the club's own teams this belongs to, for the calendar's team
   *  filter. Null for general, not-team-specific events. */
  team: string | null;
  /** Individual teams for shared training sessions. */
  teamNames?: string[];
  /** Only set for eventType "game" — the two sides' names and resolved
   *  logo images (or null if no logo is on file for that side). */
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string | null;
  awayLogo?: string | null;
  /** The exact fixture data used by the games calendar drawer. */
  gameFixture?: GameListItem;
  /** The exact fixture data used by the trainings calendar drawer. */
  trainingFixture?: TrainingListItem;
  /** Only for an event (eventType "other"): its page, its admin id, and, for an event of several days, when it
   *  starts and ends ("05.12. 10:00 – 07.12.2026 16:00"); each of its days is a separate calendar entry. */
  href?: string;
  eventId?: number;
  span?: string;
};

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatLabels(start: Date, allDay: boolean) {
  const weekdayLabel = capitalize(
    new Intl.DateTimeFormat("lv-LV", {
      timeZone: "Europe/Riga",
      weekday: "long",
    }).format(start),
  );
  const dateLabel = new Intl.DateTimeFormat("lv-LV", {
    timeZone: "Europe/Riga",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(start);
  const timeLabel = allDay
    ? null
    : new Intl.DateTimeFormat("lv-LV", {
        timeZone: "Europe/Riga",
        hour: "2-digit",
        minute: "2-digit",
      }).format(start);
  const dayLabel = new Intl.DateTimeFormat("lv-LV", {
    timeZone: "Europe/Riga",
    day: "2-digit",
  }).format(start);
  const monthLabel = capitalize(
    new Intl.DateTimeFormat("lv-LV", {
      timeZone: "Europe/Riga",
      month: "short",
    }).format(start),
  ).replace(".", "");
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Riga",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(start);

  return {
    weekdayLabel,
    dateLabel,
    timeLabel,
    dayLabel,
    monthLabel,
    dateKey,
  };
}

export function toDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Riga",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function timeToParts(time: string): [number, number] {
  const [hour, minute] = time.split(":").map(Number);
  return [hour, minute];
}

function dateKeyToParts(dateKey: string): [number, number, number] {
  const [year, month, day] = dateKey.split("-").map(Number);
  return [year, month, day];
}

/** Converts a Riga wall-clock time (as printed on lff.lv) into the real
 *  UTC instant it refers to, correctly accounting for DST. */
export function rigaWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Riga",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(guessUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");

  const rigaAsUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return new Date(guessUtc - (rigaAsUtc - guessUtc));
}

async function getAdminTrainingEvents(after: Date, before: Date, admin: boolean): Promise<CalendarEvent[]> {
  const afterKey = toDateKey(after);
  const beforeKey = toDateKey(before);

  const rows = await (admin ? listTrainings : publicTrainings)(
    and(gte(trainings.date, afterKey), lte(trainings.date, beforeKey)),
  );
  const todayKey = toDateKey(new Date());

  return rows.map((row) => {
    const teamNames = row.trainingTeams
      .slice()
      .sort((a, b) => a.team.sort - b.team.sort || a.team.name.localeCompare(b.team.name, "lv"))
      .map(({ team }) => team.name);
    const teamName = teamNames.join(", ");
    const [year, month, day] = dateKeyToParts(row.date);
    const start = rigaWallClockToUtc(year, month, day, ...timeToParts(row.startTime));
    const end = rigaWallClockToUtc(year, month, day, ...timeToParts(row.endTime));

    return {
      uid: `training-${row.id}`,
      title: `${teamName} treniņš`,
      location: row.location,
      allDay: false,
      start,
      end,
      eventType: "training",
      team: teamName || null,
      teamNames,
      trainingFixture: {
        id: row.id,
        day: String(day).padStart(2, "0"),
        month: formatLabels(start, false).monthLabel.toUpperCase(),
        year: String(year),
        rawDate: row.date,
        startTime: row.startTime,
        endTime: row.endTime,
        location: row.location,
        teamName,
        teamNames,
        teamIds: row.trainingTeams.map((t) => t.teamId),
        coaches: row.trainingCoaches.map(({ coach }) => ({
          name: coach.name,
          photoUrl: coach.photo?.url ?? null,
        })),
        isPast: row.date < todayKey,
      },
      ...formatLabels(start, false),
    };
  });
}

async function getAdminEvents(after: Date, before: Date): Promise<CalendarEvent[]> {
  const afterKey = toDateKey(after);
  const beforeKey = toDateKey(before);

  const [rows, teamsByEvent] = await Promise.all([
    db
      .select({
        id: events.id,
        title: events.title,
        date: events.date,
        endDate: events.endDate,
        startTime: events.startTime,
        endTime: events.endTime,
        location: events.location,
      })
      .from(events)
      // An event of several days counts on every day it covers, so one that started earlier still shows.
      .where(
        and(lte(events.date, beforeKey), gte(sql`coalesce(${events.endDate}, ${events.date})`, afterKey)),
      ),
    getTeamsByEvent(),
  ]);

  return rows.flatMap((row) => {
    const [year, month, day] = dateKeyToParts(row.date);
    const [endYear, endMonth, endDay] = dateKeyToParts(row.endDate ?? row.date);
    const start = rigaWallClockToUtc(year, month, day, ...timeToParts(row.startTime));
    const end = rigaWallClockToUtc(endYear, endMonth, endDay, ...timeToParts(row.endTime));
    const teamNames = teamsByEvent.get(row.id)?.map((team) => team.name) ?? [];
    const pieces = splitIntoDays(start, end);
    const shared = {
      title: row.title,
      location: row.location,
      eventType: "other" as const,
      // An event without teams belongs to no team: it is not shown under a team filter.
      team: teamNames.join(", ") || null,
      teamNames,
      href: eventPath(row.id, row.title),
      eventId: row.id,
      ...(pieces.length > 1
        ? { span: formatEventSpan(row.date, row.startTime, row.endDate, row.endTime) }
        : {}),
    };
    return pieces.map((piece) => {
      const middle = piece.part > 1 && piece.part < piece.parts;
      const labels = formatLabels(piece.start, middle);
      return {
        ...shared,
        uid: piece.parts === 1 ? `event-${row.id}` : `event-${row.id}@${piece.dateKey}`,
        allDay: middle,
        start: piece.start,
        end: piece.end,
        ...labels,
        // The last day shows when it ends; the first, when it starts; the days between are whole.
        timeLabel:
          piece.parts > 1 && piece.part === piece.parts
            ? `līdz ${row.endTime}`
            : piece.parts > 1 && piece.part === 1
              ? `no ${row.startTime}`
              : labels.timeLabel,
      };
    });
  });
}

async function getAdminGameEvents(after: Date, before: Date, admin: boolean): Promise<CalendarEvent[]> {
  const afterKey = toDateKey(after);
  const beforeKey = toDateKey(before);

  const rows = await db
    .select({
      id: games.id,
      homeTeam: games.homeTeam,
      awayTeam: games.awayTeam,
      date: games.date,
      startTime: games.startTime,
      endTime: games.endTime,
      location: games.location,
      league: games.league,
      leagueSourceId: games.leagueSourceId,
      leagueLabel: leagueSources.label,
      fixturesUrl: leagueSources.url,
      homeScore: games.homeScore,
      awayScore: games.awayScore,
      teamName: admin ? teams.name : teams.publicName,
      teamId: teams.id,
      ourSide: games.ourSide,
      ...fixtureFields,
    })
    .from(games)
    .innerJoin(teams, eq(games.teamId, teams.id))
    .leftJoin(leagueSources, eq(games.leagueSourceId, leagueSources.id))
    .where(
      and(
        admin ? undefined : eq(teams.isActive, true),
        inArray(games.status, ["normal", "technical"]),
        gte(games.date, afterKey),
        lte(games.date, beforeKey),
      ),
    );

  const logos = await resolveClubLogos(rows.flatMap((row) => [row.homeTeam, row.awayTeam]));
  const todayKey = toDateKey(new Date());

  return rows.map((row) => {
    const [year, month, day] = dateKeyToParts(row.date);
    const start = rigaWallClockToUtc(year, month, day, ...timeToParts(row.startTime));
    const end = rigaWallClockToUtc(year, month, day, ...timeToParts(row.endTime));

    return {
      uid: `game-${row.id}`,
      title: `${row.homeTeam} – ${row.awayTeam}`,
      location: row.location,
      allDay: false,
      start,
      end,
      eventType: "game",
      team: row.teamName,
      homeTeam: row.homeTeam,
      awayTeam: row.awayTeam,
      homeLogo: (row.ourSide === "away" ? row.opponentLogo : null) ?? logos.get(row.homeTeam) ?? null,
      awayLogo: (row.ourSide === "home" ? row.opponentLogo : null) ?? logos.get(row.awayTeam) ?? null,
      gameFixture: {
        id: row.id,
        day: String(day).padStart(2, "0"),
        month: formatLabels(start, false).monthLabel.toUpperCase(),
        year: String(year),
        weekday: "",
        time: row.startTime,
        endTime: row.endTime,
        ...fixtureResult(row),
        ourSide: row.ourSide,
        leagueSourceId: row.leagueSourceId,
        fixturesUrl: row.fixturesUrl,
        league: row.leagueLabel ?? row.league ?? "Draudzības spēle",
        home:
          row.homeTeam === ""
            ? { name: row.homeTeam }
            : {
                name: row.homeTeam,
                logo:
                  (row.ourSide === "away" ? row.opponentLogo : null) ?? logos.get(row.homeTeam) ?? undefined,
              },
        away:
          row.awayTeam === ""
            ? { name: row.awayTeam }
            : {
                name: row.awayTeam,
                logo:
                  (row.ourSide === "home" ? row.opponentLogo : null) ?? logos.get(row.awayTeam) ?? undefined,
              },
        venue: row.location,
        teamName: row.teamName,
        rawDate: row.date,
        isPast: row.status === "technical" || row.homeScore !== null || row.date < todayKey,
      },
      ...formatLabels(start, false),
    };
  });
}

/**
 * Wide enough window for client-side week-by-week navigation without
 * regenerating on every "prev/next week" click.
 */
function weekBrowsingWindow() {
  const now = new Date();
  const after = new Date(now);
  after.setMonth(after.getMonth() - 2);
  const before = new Date(now);
  before.setMonth(before.getMonth() + 6);
  return { after, before };
}

/** Merges FK Olaine's admin-managed trainings, events, and games for the
 *  week-browsing calendar widget. */
export async function getScheduleForWeekBrowsing(): Promise<CalendarEvent[]> {
  const { after, before } = weekBrowsingWindow();
  return getScheduleForRange(after, before, true);
}

export async function getScheduleForRange(
  after: Date,
  before: Date,
  admin = false,
): Promise<CalendarEvent[]> {
  const [trainingEvents, otherEvents, gameEvents] = await Promise.all([
    getAdminTrainingEvents(after, before, admin),
    getAdminEvents(after, before),
    getAdminGameEvents(after, before, admin),
  ]);

  return [...trainingEvents, ...otherEvents, ...gameEvents].sort(
    (a, b) => a.start.getTime() - b.start.getTime(),
  );
}
