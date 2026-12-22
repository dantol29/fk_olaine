import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { gameEvents, gameLineups, gameReferees, gameStaff, players, staff } from "@olaine/database/schema";
import { db } from "./client";
import { games, teams } from "./queries";

export async function publicProtocol(gameId: number) {
  const [game] = await db
    .select({ scoreless: games.isScoreless })
    .from(games)
    .innerJoin(teams, eq(teams.id, games.teamId))
    .where(
      and(eq(games.id, gameId), eq(teams.isActive, true), inArray(games.status, ["normal", "technical"])),
    );
  if (!game) return null;
  const second = alias(players, "second");
  const [events, lineup, officials, personnel] = await Promise.all([
    db
      .select({
        id: gameEvents.id,
        side: gameEvents.side,
        kind: gameEvents.kind,
        minute: gameEvents.minute,
        added: gameEvents.addedMinutes,
        second: gameEvents.second,
        name: sql<string | null>`coalesce(${players.name},${gameEvents.playerName})`,
        other: sql<string | null>`coalesce(${second.name},${gameEvents.secondPlayerName})`,
      })
      .from(gameEvents)
      .leftJoin(players, and(eq(gameEvents.playerId, players.id), eq(players.isVisible, true)))
      .leftJoin(second, and(eq(gameEvents.secondPlayerId, second.id), eq(second.isVisible, true)))
      .where(
        and(
          eq(gameEvents.gameId, gameId),
          game.scoreless
            ? inArray(gameEvents.kind, ["yellow", "red", "second_yellow", "substitution"])
            : undefined,
        ),
      )
      .orderBy(
        sql`coalesce(${gameEvents.minute},9999)`,
        sql`coalesce(${gameEvents.addedMinutes},0)`,
        gameEvents.second,
        gameEvents.sequence,
        gameEvents.id,
      ),
    db
      .select({
        id: gameLineups.id,
        side: gameLineups.side,
        name: players.name,
        number: gameLineups.number,
        starter: gameLineups.isStarter,
        captain: gameLineups.isCaptain,
        keeper: gameLineups.isGoalkeeper,
      })
      .from(gameLineups)
      .innerJoin(players, eq(players.id, gameLineups.playerId))
      .where(and(eq(gameLineups.gameId, gameId), eq(players.isVisible, true)))
      .orderBy(desc(gameLineups.isStarter), asc(gameLineups.number), players.name),
    db
      .select({ id: gameReferees.id, name: gameReferees.name, role: gameReferees.roleText })
      .from(gameReferees)
      .where(eq(gameReferees.gameId, gameId))
      .orderBy(gameReferees.id),
    db
      .select({ id: gameStaff.id, side: gameStaff.side, name: staff.name, role: gameStaff.roleText })
      .from(gameStaff)
      .innerJoin(staff, eq(staff.id, gameStaff.staffId))
      .where(and(eq(gameStaff.gameId, gameId), eq(staff.isVisible, true)))
      .orderBy(gameStaff.id),
  ]);
  return { events, lineup, officials, personnel };
}
