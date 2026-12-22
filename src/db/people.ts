import { audit } from "./audit";
import { and, eq, inArray } from "drizzle-orm";
import { db, type Transaction } from "./client";
import * as s from "@olaine/database/schema";
import { photo } from "./content";

export async function teamSport(tx: Transaction, teamId: number) {
  const [sport] = await tx
    .select({ sportId: s.sports.id, seasonId: s.sports.currentSeasonId })
    .from(s.teams)
    .innerJoin(s.sports, eq(s.teams.sportId, s.sports.id))
    .where(eq(s.teams.id, teamId));
  if (!sport?.seasonId) throw new Error("Missing current season");
  return { sportId: sport.sportId, seasonId: sport.seasonId };
}
type TeamOptions = { isActive?: boolean; sportId: number; gender: (typeof s.TEAM_GENDERS)[number] };
export function saveTeam(
  name: string,
  sort: number,
  isMain: boolean,
  id?: number,
  options?: TeamOptions,
  actor?: number,
) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.teams).where(eq(s.teams.id, id)) : [];
    const [sport] = await tx
      .select()
      .from(s.sports)
      .where(options ? eq(s.sports.id, options.sportId) : eq(s.sports.key, "football"));
    if (!sport?.currentSeasonId) throw new Error("Missing sport");
    const { id: sportId, mainTeamId } = sport;
    if (id !== undefined) {
      const [existing] = await tx.select().from(s.teams).where(eq(s.teams.id, id));
      if (existing?.sportId !== sportId) throw new Error("Cannot change a team's sport");
    }
    const [team] =
      id === undefined
        ? await tx
            .insert(s.teams)
            .values({
              sportId,
              name,
              sort,
              isActive: options?.isActive ?? true,
              gender: options?.gender ?? "female",
              createdAt: Date.now(),
            })
            .returning()
        : await tx
            .update(s.teams)
            .set({ name, sort, isActive: options?.isActive, gender: options?.gender })
            .where(eq(s.teams.id, id))
            .returning();
    if (options?.isActive === false) isMain = false;
    if (isMain || mainTeamId === team.id)
      await tx
        .update(s.sports)
        .set({ mainTeamId: isMain ? team.id : null })
        .where(eq(s.sports.id, sportId));
    if (actor) {
      const [saved] = await tx.select().from(s.teams).where(eq(s.teams.id, team.id));
      await audit(tx, actor, "teams", team.id, id ? "update" : "create", prior, saved);
    }
    return team.id;
  });
}
export function removeTeam(id: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.teams).where(eq(s.teams.id, id)) : [];
    await tx.update(s.sports).set({ mainTeamId: null }).where(eq(s.sports.mainTeamId, id));
    await tx.delete(s.staffPositions).where(eq(s.staffPositions.teamId, id));
    await tx.delete(s.articleTeams).where(eq(s.articleTeams.teamId, id));
    await tx.delete(s.eventTeams).where(eq(s.eventTeams.teamId, id));
    await removeRosters(tx, eq(s.teamRosters.teamId, id));
    await tx.delete(s.teams).where(eq(s.teams.id, id));
    if (actor && prior) await audit(tx, actor, "teams", id, "delete", prior);
  });
}
async function removeRosters(tx: Transaction, where: ReturnType<typeof eq>) {
  await tx.delete(s.teamRosters).where(where);
}
export function removePlayer(id: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.players).where(eq(s.players.id, id)) : [];
    await removeRosters(tx, eq(s.teamRosters.playerId, id));
    await tx.delete(s.players).where(eq(s.players.id, id));
    if (actor && prior) await audit(tx, actor, "players", id, "delete", prior);
  });
}
type PersonPhoto = { photoUrl?: string | null };
async function portrait(tx: Transaction, url?: string | null) {
  return url === undefined ? undefined : url ? await photo(tx, url) : null;
}
type Player = Pick<
  typeof s.players.$inferInsert,
  "name" | "birthdate" | "number" | "position" | "nationality"
> &
  PersonPhoto &
  Partial<Pick<typeof s.players.$inferInsert, "adminNote" | "isVisible" | "status">>;
export function savePlayer({ photoUrl, ...fields }: Player, teamIds: number[], id?: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.players).where(eq(s.players.id, id)) : [];
    const createdAt = Date.now();
    const values = { ...fields, photoId: await portrait(tx, photoUrl) };
    const [player] =
      id === undefined
        ? await tx
            .insert(s.players)
            .values({ status: "active", isVisible: true, ...values, createdAt })
            .returning()
        : await tx.update(s.players).set(values).where(eq(s.players.id, id)).returning();
    const playerId = player.id;
    const current = tx.select({ id: s.sports.currentSeasonId }).from(s.sports);
    await tx
      .update(s.teamRosters)
      .set({ hasLeft: true })
      .where(and(eq(s.teamRosters.playerId, playerId), inArray(s.teamRosters.seasonId, current)));
    for (const teamId of new Set(teamIds)) {
      const { seasonId } = await teamSport(tx, teamId);
      await tx
        .insert(s.teamRosters)
        .values({ playerId, teamId, seasonId, createdAt })
        .onConflictDoUpdate({
          target: [s.teamRosters.playerId, s.teamRosters.teamId, s.teamRosters.seasonId],
          set: { hasLeft: false },
        })
        .returning();
    }
    if (actor) {
      const [saved] = await tx.select().from(s.players).where(eq(s.players.id, playerId));
      await audit(tx, actor, "players", playerId, id ? "update" : "create", prior, saved);
    }
    return playerId;
  });
}
type Coach = PersonPhoto & {
  isVisible?: boolean;
  name: string;
  position: string;
};
export function saveCoach(
  { name, position, photoUrl, isVisible }: Coach,
  teamIds: number[],
  id?: number,
  roles = new Map<number, string>(),
  actor?: number,
) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.staff).where(eq(s.staff.id, id)) : [];
    const createdAt = Date.now();
    const values = { name, isVisible, photoId: await portrait(tx, photoUrl) };
    const [staff] =
      id === undefined
        ? await tx
            .insert(s.staff)
            .values({ status: "active", ...values, isVisible: isVisible ?? true, createdAt })
            .returning()
        : await tx.update(s.staff).set(values).where(eq(s.staff.id, id)).returning();
    const [role] = await tx
      .insert(s.staffRoles)
      .values({ name: position, createdAt })
      .onConflictDoUpdate({ target: s.staffRoles.name, set: { name: position } })
      .returning();
    const staffId = staff.id;
    await tx.delete(s.staffPositions).where(eq(s.staffPositions.staffId, staffId));
    for (const teamId of [null, ...new Set(teamIds)]) {
      const title = teamId && roles.get(teamId);
      const assigned = title
        ? (
            await tx
              .insert(s.staffRoles)
              .values({ name: title, createdAt })
              .onConflictDoUpdate({ target: s.staffRoles.name, set: { name: title } })
              .returning()
          )[0]
        : role;
      await tx.insert(s.staffPositions).values({ staffId, roleId: assigned.id, teamId, createdAt });
    }
    if (actor) {
      const [saved] = await tx.select().from(s.staff).where(eq(s.staff.id, staffId));
      await audit(tx, actor, "staff", staffId, id ? "update" : "create", prior, saved);
    }
    return staffId;
  });
}
export function removeCoach(id: number, actor?: number) {
  return db.transaction(async (tx) => {
    const [prior] = actor && id ? await tx.select().from(s.staff).where(eq(s.staff.id, id)) : [];
    await tx.update(s.articles).set({ authorStaffId: null }).where(eq(s.articles.authorStaffId, id));
    await tx.delete(s.staff).where(eq(s.staff.id, id));
    if (actor && prior) await audit(tx, actor, "staff", id, "delete", prior);
  });
}
