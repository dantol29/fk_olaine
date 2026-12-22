import { cache } from "react";
import { asc, and, inArray, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { db } from "./client";
import * as s from "@olaine/database/schema";
import type { ArticleCategory } from "@/lib/jaunumi";

export const teams = db
  .select({
    ...getTableColumns(s.teams),
    publicName:
      sql<string>`case when exists(select 1 from teams other where other.is_active=1 and other.id<>teams.id and other.name=teams.name) then teams.name||' · '||sports.name else teams.name end`.as(
        "public_name",
      ),
    sportName: sql<string>`${s.sports.name}`.as("sport_name"),
    isMain: sql<boolean>`coalesce(${s.sports.mainTeamId}=${s.teams.id},0)`.mapWith(Boolean).as("is_main"),
    groupPhotoUrl: s.photos.url,
  })
  .from(s.teams)
  .innerJoin(s.sports, eq(s.sports.id, s.teams.sportId))
  .leftJoin(s.photos, eq(s.photos.id, s.teams.groupPhotoId))
  .as("team_cards");

export const players = db
  .select({
    id: s.players.id,
    name: s.players.name,
    birthdate: s.players.birthdate,
    status: s.players.status,
    isVisible: s.players.isVisible,
    number: s.players.number,
    position: s.players.position,
    createdAt: s.players.createdAt,
    photoUrl: s.photos.url,
    nationality: sql<string>`coalesce(${s.players.nationality},'LV')`.as("country"),
  })
  .from(s.players)
  .leftJoin(s.photos, eq(s.photos.id, s.players.photoId))
  .as("player_cards");

export const playerTeams = db
  .select({
    ...getTableColumns(s.teamRosters),
    photoUrl: s.photos.url,
    goals: sql<number>`(select count(*) from game_events ge
join games g on g.id=ge.game_id
join entries e on e.id=case ge.side when 'home' then g.home_entry_id else g.away_entry_id end
join championships c on c.id=e.championship_id
join entry_teams et on et.entry_id=e.id
where ge.player_id=team_rosters.player_id and et.team_id=team_rosters.team_id
and c.is_scoreless=0 and c.season_id=team_rosters.season_id and g.status in ('normal','technical')
and ge.kind in ('goal','penalty_goal','penalty_goal_10m'))`.as("goals"),
  })
  .from(s.teamRosters)
  .innerJoin(s.sports, eq(s.sports.currentSeasonId, s.teamRosters.seasonId))
  .leftJoin(s.photos, eq(s.photos.id, s.teamRosters.photoId))
  .where(eq(s.teamRosters.hasLeft, false))
  .as("rosters");

export const coaches = db
  .select({
    id: s.staff.id,
    name: s.staff.name,
    isVisible: s.staff.isVisible,
    createdAt: s.staff.createdAt,
    photoUrl: s.photos.url,
    position:
      sql<string>`coalesce((select r.name from staff_positions p join staff_roles r on r.id=p.role_id where p.staff_id=staff.id order by p.team_id is not null,p.id limit 1),'')`.as(
        "role_name",
      ),
  })
  .from(s.staff)
  .leftJoin(s.photos, eq(s.photos.id, s.staff.photoId))
  .as("coach_cards");

const home = alias(s.opponents, "home"),
  away = alias(s.opponents, "away");
export const games = db
  .select({
    ...getTableColumns(s.games),
    seasonId: s.championships.seasonId,
    seasonName: sql<string>`${s.seasons.name}`.as("fixture_season_name"),
    currentSeason: sql<number>`coalesce(${s.sports.currentSeasonId}=${s.seasons.id},0)`.as("current_season"),
    isScoreless: s.championships.isScoreless,
    sportId: s.seasons.sportId,
    sportName: sql<string>`${s.sports.name}`.as("fixture_sport"),
    opponentLogo: sql<
      string | null
    >`(select url from photos where id=coalesce(${home.logoPhotoId},${away.logoPhotoId}))`.as(
      "opponent_logo",
    ),
    teamId: s.entryTeams.teamId,
    ourSide: sql<"home" | "away">`iif(${s.games.homeEntryId} is null,'away','home')`.as("our_side"),
    homeTeam: sql<string>`coalesce(${home.name},${s.entries.name})`.as("home_team"),
    awayTeam: sql<string>`coalesce(${away.name},${s.entries.name})`.as("away_team"),
    endTime: sql<string>`coalesce(${s.games.endTime},${s.games.startTime})`.as("ends"),
    location: s.venues.name,
    leagueSourceId: sql<
      number | null
    >`case when exists(select 1 from source_links join sources active on active.id=source_links.source_id where source_id=game_sources.source_id and active.is_enabled=1 and source_links.name='url') then game_sources.source_id end`.as(
      "configured_source_id",
    ),
    source: sql<"manual" | "lff">`iif(${s.gameSources.sourceId} is null,'manual','lff')`.as("origin"),
    league: sql<string | null>`nullif(${s.championships.name},'Draudzības spēles')`.as("league"),
  })
  .from(s.games)
  .innerJoin(s.entries, eq(s.entries.id, sql`coalesce(${s.games.homeEntryId},${s.games.awayEntryId})`))
  .innerJoin(s.entryTeams, eq(s.entryTeams.entryId, s.entries.id))
  .innerJoin(s.championships, eq(s.championships.id, s.entries.championshipId))
  .innerJoin(s.seasons, eq(s.seasons.id, s.championships.seasonId))
  .innerJoin(s.sports, eq(s.sports.id, s.seasons.sportId))
  .innerJoin(s.venues, eq(s.venues.id, s.games.venueId))
  .leftJoin(home, eq(home.id, s.games.homeOpponentId))
  .leftJoin(away, eq(away.id, s.games.awayOpponentId))

  .leftJoin(s.gameSources, eq(s.gameSources.gameId, s.games.id))
  .as("fixtures");

const link = (kind: string) =>
  sql<string | null>`(select url from source_links where source_id=sources.id and name=${kind} limit 1)`.as(
    kind,
  );
export const leagueSources = db
  .select({
    id: s.sources.id,
    seasonId: s.championships.seasonId,
    seasonName: sql<string>`${s.seasons.name}`.as("season_name"),
    isScheduled: s.sources.isScheduled,
    isEnabled: s.sources.isEnabled,
    activeSeason:
      sql<number>`(${s.sports.currentSeasonId}=${s.seasons.id} AND ${s.championships.isCurrent}=1)`.as(
        "active_season",
      ),
    createdAt: s.sources.createdAt,
    teamId: s.entryTeams.teamId,
    label: s.championships.name,
    logoUrl: s.photos.url,
    displayOrder: s.championships.sortOrder,
    url: sql<string>`(select url from source_links where source_id=sources.id and name='url' limit 1)`.as(
      "fixture_url",
    ),
    standingsUrl: link("standings_url"),
    topScorersUrl: link("top_scorers_url"),
  })
  .from(s.sources)
  .innerJoin(s.entries, eq(s.entries.id, s.sources.entryId))
  .innerJoin(s.entryTeams, eq(s.entryTeams.entryId, s.entries.id))
  .innerJoin(s.championships, eq(s.championships.id, s.entries.championshipId))
  .innerJoin(s.seasons, eq(s.seasons.id, s.championships.seasonId))
  .innerJoin(s.sports, eq(s.sports.id, s.seasons.sportId))
  .leftJoin(s.photos, eq(s.photos.id, s.championships.logoPhotoId))
  .where(
    sql`sources.is_enabled=1 and exists(select 1 from source_links where source_id=sources.id and name='url')`,
  )
  .as("feeds");

import { TRAINING_TITLE } from "@/lib/training-store";
export { TRAINING_TITLE };
export const events = db
  .select({
    ...getTableColumns(s.events),
    location: s.venues.name,
    image: s.photos.url,
    gallery: sql<
      string | null
    >`(select group_concat(url,char(10)) from (select p.url from event_photos g join photos p on p.id=g.photo_id where g.event_id=events.id order by g.position))`.as(
      "gallery",
    ),
  })
  .from(s.events)
  .innerJoin(s.venues, eq(s.venues.id, s.events.venueId))
  .leftJoin(s.photos, eq(s.photos.id, s.events.photoId))
  .where(sql`${s.events.title} <> ${TRAINING_TITLE}`)
  .as("event_cards");

export const articles = db
  .select({
    ...getTableColumns(s.articles),
    image: s.photos.url,
    authorCoachId: s.articles.authorStaffId,
    category: sql<ArticleCategory>`${s.articles.category}`.as("topic"),
    teamId: sql<
      number | null
    >`(select team_id from article_teams where article_id=articles.id order by team_id limit 1)`.as(
      "team_id",
    ),
    highlights: sql<
      string | null
    >`(select group_concat(url,char(10)) from (select p.url from article_photos g join photos p on p.id=g.photo_id where g.article_id=articles.id order by g.position))`.as(
      "highlights",
    ),
  })
  .from(s.articles)
  .innerJoin(s.photos, eq(s.photos.id, s.articles.photoId))
  .as("news");

export const partners = db
  .select({
    ...getTableColumns(s.partners),
    logoUrl: s.photos.url,
    logoWidth: sql<number>`coalesce(${s.photos.width},1)`.as("logo_width"),
    logoHeight: sql<number>`coalesce(${s.photos.height},1)`.as("logo_height"),
  })
  .from(s.partners)
  .innerJoin(s.photos, eq(s.photos.id, s.partners.photoId))
  .as("sponsors");

export const clubPages = db
  .select({
    ...getTableColumns(s.clubPages),
    images: sql<string>`json_object('version',1,'layout',layout,'actions',
      (select json_group_array(json_object('label',label,'href',href,'style',style,'newTab',json(iif(new_tab,'true','false'))))
       from (select * from club_page_actions where club_page_id=club_pages.id order by position)),
      'photos',(select json_group_array(json_object('src',url,'alt',alt,'caption',caption))
       from (select p.url,g.alt,g.caption from club_page_photos g join photos p on p.id=g.photo_id where club_page_id=club_pages.id order by position)))`.as(
      "images",
    ),
  })
  .from(s.clubPages)
  .as("pages");

export async function publicClubs() {
  const rows = await db.select().from(teams).where(eq(teams.isActive, true)).orderBy(teams.sort, teams.name);
  return rows.map((t) => ({ ...t, name: t.publicName }));
}
export async function publicTeamOptions() {
  return (await publicClubs()).map(({ id, name }) => ({ id, name }));
}
export function listPlayers() {
  return db.select().from(players);
}
export function listStaff() {
  return db.select().from(coaches).orderBy(coaches.name);
}
export function listArticles() {
  return db.select().from(articles).orderBy(desc(articles.date), desc(articles.createdAt));
}
export function listEvents() {
  return db.select().from(events);
}
export type ArticleRow = Awaited<ReturnType<typeof listArticles>>[number];

export type Partner = Awaited<ReturnType<typeof listPartners>>[number];
export function listPartners() {
  return db.select().from(partners).orderBy(partners.id);
}
export function listFeeds() {
  return db.select().from(leagueSources);
}

// Group the current season once per server render. Keep query results
// request-scoped so the next request sees committed admin edits.
export const roster = cache(async function roster(includeHidden = false) {
  const [clubs, people, staff, links, positions] = await Promise.all([
    includeHidden ? db.select().from(teams).orderBy(teams.sort, teams.name) : publicClubs(),
    listPlayers().where(includeHidden ? undefined : eq(players.isVisible, true)),
    listStaff().where(includeHidden ? undefined : eq(coaches.isVisible, true)),
    db.select().from(playerTeams),
    db
      .select({ coachId: s.staffPositions.staffId, teamId: s.staffPositions.teamId, role: s.staffRoles.name })
      .from(s.staffPositions)
      .innerJoin(s.staffRoles, eq(s.staffRoles.id, s.staffPositions.roleId)),
  ]);
  const byTeam = new Map(clubs.map((row) => [row.id, row]));
  const byPlayer = new Map(people.map((row) => [row.id, row]));
  const byStaff = new Map(staff.map((row) => [row.id, row]));
  const memberships = links.flatMap((link) => {
    const player = byPlayer.get(link.playerId),
      team = byTeam.get(link.teamId);
    return player && team ? [{ ...link, player, team }] : [];
  });
  const assignments = positions.flatMap((link) => {
    const coach = byStaff.get(link.coachId),
      team = link.teamId && byTeam.get(link.teamId);
    return coach && team
      ? [
          {
            coachId: coach.id,
            teamId: team.id,
            team,
            role: link.role,
            coach: { ...coach, position: link.role },
          },
        ]
      : [];
  });
  return {
    teams: clubs.map((team) => ({
      ...team,
      playerTeams: memberships.filter((link) => link.teamId === team.id),
      coachTeams: assignments.filter((link) => link.teamId === team.id),
    })),
    players: people
      .filter((p) => includeHidden || memberships.some((m) => m.playerId === p.id))
      .map((player) => ({
        ...player,
        playerTeams: memberships.filter((link) => link.playerId === player.id),
      })),
    coaches: staff.map((coach) => ({
      ...coach,
      coachTeams: assignments.filter((link) => link.coachId === coach.id),
    })),
    memberships,
  };
});

export async function news(where?: import("drizzle-orm").SQL, limit = -1, includeHidden = false) {
  const [rows, clubs, staff] = await Promise.all([
    listArticles().where(where).limit(limit),
    includeHidden ? db.select().from(teams) : publicClubs(),
    listStaff().where(includeHidden ? undefined : eq(coaches.isVisible, true)),
  ]);
  return rows.map((article) => ({
    ...article,
    team: clubs.find((t) => t.id === article.teamId) ?? null,
    authorCoach: staff.find((c) => c.id === article.authorCoachId) ?? null,
  }));
}
export async function eventWithTeams(id: number) {
  const [event] = await listEvents().where(eq(events.id, id));
  return (
    event && {
      ...event,
      eventTeams: await db.select().from(s.eventTeams).where(eq(s.eventTeams.eventId, id)),
    }
  );
}

export async function listPolls(id?: number) {
  const rows = await db
    .select()
    .from(s.polls)
    .where(id === undefined ? undefined : eq(s.polls.id, id))
    .orderBy(s.polls.createdAt, s.polls.id);
  const options = await db
    .select()
    .from(s.pollOptions)
    .where(id === undefined ? undefined : eq(s.pollOptions.pollId, id))
    .orderBy(s.pollOptions.id);
  return rows.map((p) => ({ ...p, options: options.filter((o) => o.pollId === p.id) }));
}

export async function listTrainings(filter?: import("drizzle-orm").SQL, archive = false) {
  const order = archive ? desc : asc;
  const rows = await db
    .select({ session: s.events, location: s.venues.name })
    .from(s.events)
    .innerJoin(s.venues, eq(s.venues.id, s.events.venueId))
    .where(and(eq(s.events.title, TRAINING_TITLE), filter))
    .orderBy(order(s.events.date), order(s.events.startTime));
  if (!rows.length) return [];
  const links = await db
    .select({ eventId: s.eventTeams.eventId, teamId: s.eventTeams.teamId, team: s.teams })
    .from(s.eventTeams)
    .innerJoin(s.teams, eq(s.teams.id, s.eventTeams.teamId))
    .where(
      inArray(
        s.eventTeams.eventId,
        rows.map((r) => r.session.id),
      ),
    );
  const staff = await listStaff();
  return rows.map(({ session, location }) => ({
    ...session,
    location,
    trainingTeams: links.filter((l) => l.eventId === session.id),
    trainingCoaches: (session.description ?? "")
      .split("\n")
      .filter((line) => line.startsWith("Treneris: "))
      .map((line) => {
        const name = line.slice("Treneris: ".length);
        const matches = staff.filter((c) => c.name === name);
        const coach = matches.length === 1 ? matches[0] : undefined;
        return {
          coachId: coach?.id ?? 0,
          coach: { name, photo: coach?.photoUrl ? { url: coach.photoUrl } : null },
        };
      }),
  }));
}

export async function publicTrainings(filter?: import("drizzle-orm").SQL) {
  const [rows, clubs, staff] = await Promise.all([listTrainings(filter), publicClubs(), listStaff()]);
  const labels = new Map(clubs.map((c) => [c.id, c.name]));
  const visible = new Set(staff.filter((c) => c.isVisible).map((c) => c.id));
  return rows.flatMap((row) => {
    const trainingTeams = row.trainingTeams.flatMap((link) => {
      const name = labels.get(link.teamId);
      return name ? [{ ...link, team: { ...link.team, name } }] : [];
    });
    return trainingTeams.length
      ? [
          {
            ...row,
            description: null,
            trainingTeams,
            trainingCoaches: row.trainingCoaches.filter((c) => visible.has(c.coachId)),
          },
        ]
      : [];
  });
}
