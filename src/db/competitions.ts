import { sql, and, eq, ne, or } from "drizzle-orm";
import { db, type Transaction } from "./client";
import * as s from "@olaine/database/schema";
import { audit } from "./audit";
import { games as gameCards } from "./queries";
import { resolveOpponent } from "./directories";
import { photo, venue } from "./content";
import { teamSport } from "./people";

async function entry(tx: Transaction, teamId: number, label: string | null) {
  const { seasonId } = await teamSport(tx, teamId);
  const createdAt = Date.now(),
    name = label || "Draudzības spēles";
  const [championship] = await tx
    .insert(s.championships)
    .values({ seasonId, name, isFriendly: !label, createdAt })
    .onConflictDoUpdate({ target: [s.championships.seasonId, s.championships.name], set: { name } })
    .returning();
  const championshipId = championship.id;
  const [existing] = await tx
    .select({ id: s.entries.id })
    .from(s.entries)
    .innerJoin(s.entryTeams, eq(s.entries.id, s.entryTeams.entryId))
    .where(and(eq(s.entries.championshipId, championshipId), eq(s.entryTeams.teamId, teamId)));
  if (existing) return { entryId: existing.id, championshipId };
  const [team] = await tx.select().from(s.teams).where(eq(s.teams.id, teamId));
  const [created] = await tx
    .insert(s.entries)
    .values({ championshipId, name: team.name, createdAt })
    .returning();
  await tx.insert(s.entryTeams).values({ entryId: created.id, teamId });
  return { entryId: created.id, championshipId };
}

type Feed = {
  isScheduled?: boolean;
  teamId: number;
  label: string;
  logoUrl: string | null;
  displayOrder: number;
  url: string;
  standingsUrl: string | null;
  topScorersUrl: string | null;
};
export function saveFeed(data: Feed, id?: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.sources).where(eq(s.sources.id, id)) : [];
    const [existing] = id
      ? await tx
          .select({
            entryId: s.sources.entryId,
            championshipId: s.championships.id,
            teamId: s.entryTeams.teamId,
            label: s.championships.name,
          })
          .from(s.sources)
          .innerJoin(s.entries, eq(s.entries.id, s.sources.entryId))
          .innerJoin(s.entryTeams, eq(s.entryTeams.entryId, s.entries.id))
          .innerJoin(s.championships, eq(s.championships.id, s.entries.championshipId))
          .where(eq(s.sources.id, id))
      : [];
    const { entryId, championshipId } =
      existing && existing.teamId === data.teamId && existing.label === data.label
        ? existing
        : await entry(tx, data.teamId, data.label);
    const createdAt = Date.now(),
      displayOrder = data.displayOrder;
    await tx
      .update(s.championships)
      .set({ sortOrder: displayOrder, logoPhotoId: data.logoUrl ? await photo(tx, data.logoUrl) : null })
      .where(eq(s.championships.id, championshipId));
    const [source] =
      id === undefined
        ? await tx
            .insert(s.sources)
            .values({
              entryId,
              type: "lff",
              isEnabled: true,
              isScheduled: data.isScheduled ?? true,
              createdAt,
            })
            .returning()
        : await tx
            .update(s.sources)
            .set({ entryId, isScheduled: data.isScheduled })
            .where(eq(s.sources.id, id))
            .returning();
    const sourceId = source.id;
    await tx.delete(s.sourceLinks).where(eq(s.sourceLinks.sourceId, sourceId));
    for (const [name, url] of Object.entries({
      url: data.url,
      standings_url: data.standingsUrl,
      top_scorers_url: data.topScorersUrl,
    })) {
      if (url) await tx.insert(s.sourceLinks).values({ sourceId, name, url, createdAt });
    }
    if (actor) {
      const [saved] = await tx.select().from(s.sources).where(eq(s.sources.id, sourceId));
      await audit(tx, actor, "sources", sourceId, id ? "update" : "create", prior, saved);
    }
    return sourceId;
  });
}
export function removeFeed(id: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.sources).where(eq(s.sources.id, id)) : [];
    await tx.update(s.sources).set({ isEnabled: false, isScheduled: false }).where(eq(s.sources.id, id));
    await tx
      .update(s.syncProposals)
      .set({ status: "outdated", resolvedAt: Date.now() })
      .where(and(eq(s.syncProposals.sourceId, id), eq(s.syncProposals.status, "open")));
    if (actor && prior)
      await audit(tx, actor, "sources", id, "update", prior, {
        ...prior,
        isEnabled: false,
        isScheduled: false,
      });
  });
}

type Fixture = Pick<
  typeof s.games.$inferInsert,
  "date" | "startTime" | "endTime" | "homeScore" | "awayScore" | "notes"
> & {
  teamId: number;
  homeTeam: string;
  awayTeam: string;
  ourSide?: "home" | "away";
  location: string;
  leagueSourceId: number | null;
  league: string | null;
  externalId?: string | null;
  protocolUrl?: string | null;
  source?: "lff" | "manual";
  createdAt?: number;
};
async function writeGame(tx: Transaction, data: Fixture, id?: number) {
  const {
    teamId,
    homeTeam,
    awayTeam,
    ourSide,
    location,
    leagueSourceId: sourceId,
    league,
    source,
    externalId,
    protocolUrl,
    createdAt = Date.now(),
    ...fields
  } = data;
  if (source === "lff" && sourceId === null) throw new Error("Missing league source");
  const { sportId } = await teamSport(tx, teamId);
  const home = ourSide ? ourSide === "home" : /olaine/i.test(homeTeam);
  if (!ourSide && home === /olaine/i.test(awayTeam))
    throw new Error("Cannot identify the FK side of this fixture");
  let entryId: number;
  if (sourceId !== null) {
    const [feed] = await tx
      .select({ entryId: s.sources.entryId })
      .from(s.sources)
      .innerJoin(s.entryTeams, eq(s.sources.entryId, s.entryTeams.entryId))
      .where(and(eq(s.sources.id, sourceId), eq(s.sources.isEnabled, true), eq(s.entryTeams.teamId, teamId)));
    if (!feed) throw new Error("Invalid league source for team");
    entryId = feed.entryId;
  } else {
    // Editing a past game must not move its entry to the new season.
    const [prior] = id
      ? await tx
          .select({
            home: s.games.homeEntryId,
            away: s.games.awayEntryId,
            league: sql<string | null>`nullif(${s.championships.name},'Draudzības spēles')`,
            team: s.entryTeams.teamId,
          })
          .from(s.games)
          .innerJoin(
            s.entries,
            eq(s.entries.id, sql`coalesce(${s.games.homeEntryId},${s.games.awayEntryId})`),
          )
          .innerJoin(s.championships, eq(s.championships.id, s.entries.championshipId))
          .innerJoin(
            s.entryTeams,
            or(eq(s.entryTeams.entryId, s.games.homeEntryId), eq(s.entryTeams.entryId, s.games.awayEntryId)),
          )
          .where(eq(s.games.id, id))
      : [];
    entryId =
      prior && prior.team === teamId && prior.league === league
        ? (prior.home ?? prior.away)!
        : (await entry(tx, teamId, league)).entryId;
  }
  // The competition entry owns the club name across the season. Use the
  // first fixture to establish it without renaming earlier matches on edits.
  const [used] = await tx
    .select({ id: s.games.id })
    .from(s.games)
    .where(or(eq(s.games.homeEntryId, entryId), eq(s.games.awayEntryId, entryId)))
    .limit(1);
  if (!used)
    await tx
      .update(s.entries)
      .set({ name: home ? homeTeam : awayTeam })
      .where(
        and(
          eq(s.entries.id, entryId),
          sql`not exists(select 1 from entries other where other.championship_id=entries.championship_id and other.id<>entries.id and other.name=${home ? homeTeam : awayTeam})`,
        ),
      );
  const name = home ? awayTeam : homeTeam;
  const known = await resolveOpponent(tx, sportId, name);
  const [opponent] = known
    ? [{ id: known }]
    : await tx
        .insert(s.opponents)
        .values({ name, sportId, createdAt })
        .onConflictDoUpdate({ target: [s.opponents.sportId, s.opponents.name], set: { name } })
        .returning();
  const values = {
    ...fields,
    venueId: await venue(tx, location),
    homeEntryId: home ? entryId : null,
    awayEntryId: home ? null : entryId,
    homeOpponentId: home ? null : opponent.id,
    awayOpponentId: home ? opponent.id : null,
  };
  const [game] =
    id === undefined
      ? await tx
          .insert(s.games)
          .values({ ...values, createdAt })
          .returning()
      : await tx.update(s.games).set(values).where(eq(s.games.id, id)).returning();
  const gameId = game.id;
  await tx
    .delete(s.gameSources)
    .where(
      and(
        eq(s.gameSources.gameId, gameId),
        sourceId === null
          ? sql`(exists(select 1 from source_links where source_id=game_sources.source_id and name='url') or not exists(select 1 from sources where id=game_sources.source_id and entry_id=${entryId}))`
          : ne(s.gameSources.sourceId, sourceId),
      ),
    );
  if (sourceId !== null)
    await tx
      .insert(s.gameSources)
      .values({ gameId, sourceId, createdAt, lastSeenAt: createdAt, externalId, url: protocolUrl })
      .onConflictDoNothing();
  return gameId;
}
export function saveGame(data: Fixture, id?: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.games).where(eq(s.games.id, id)) : [];
    const gameId = await writeGame(tx, data, id);
    if (actor) {
      const [saved] = await tx.select().from(s.games).where(eq(s.games.id, gameId));
      await audit(tx, actor, "games", gameId, id ? "update" : "create", prior, saved);
    }
    return gameId;
  });
}
export function importGames(rows: Fixture[], user: number | null = null) {
  return db.transaction(async (tx) => {
    let count = 0;
    for (const row of rows) {
      if (row.externalId) {
        const [ignored] = await tx
          .select()
          .from(s.syncIgnoredGames)
          .where(
            and(eq(s.syncIgnoredGames.sourceType, "lff"), eq(s.syncIgnoredGames.externalId, row.externalId)),
          );
        const [seen] = await tx
          .select()
          .from(s.gameSources)
          .where(
            and(
              eq(s.gameSources.externalId, row.externalId),
              eq(s.gameSources.sourceId, row.leagueSourceId!),
            ),
          );
        if (ignored || seen) continue;
      }
      const id = await writeGame(tx, row);
      await audit(tx, user, "games", id, "create", null, row, row.leagueSourceId ?? undefined);
      count++;
    }
    return count;
  });
}
export function removeGame(id: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.games).where(eq(s.games.id, id)) : [];
    const [game] = await tx.select().from(gameCards).where(eq(gameCards.id, id));
    const links = await tx
      .select({ sourceType: s.sources.type, externalId: s.gameSources.externalId })
      .from(s.gameSources)
      .innerJoin(s.sources, eq(s.sources.id, s.gameSources.sourceId))
      .where(eq(s.gameSources.gameId, id));
    for (const link of links)
      if (link.externalId)
        await tx
          .insert(s.syncIgnoredGames)
          .values({
            sourceType: link.sourceType,
            externalId: link.externalId,
            label: [game.date, game.startTime, game.homeTeam, "–", game.awayTeam].join(" "),
            createdAt: Date.now(),
          })
          .onConflictDoNothing();
    await tx.delete(s.games).where(eq(s.games.id, id));
    if (actor && prior) await audit(tx, actor, "games", id, "delete", prior);
  });
}
