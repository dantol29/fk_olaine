import { audit } from "./audit";
import { getTableName, and, eq } from "drizzle-orm";
import { db } from "./client";
import * as s from "@olaine/database/schema";
import { games } from "./queries";

export type ProtocolPart = "lineup" | "event" | "staff" | "referee" | "result";
export class ProtocolError extends Error {}
function field(form: FormData, key: string) {
  const value = String(form.get(key) ?? "").trim();
  if (value.length > 160) throw new ProtocolError("Teksts ir pārāk garš.");
  return value || null;
}
function integer(form: FormData, key: string, max = 999) {
  const value = field(form, key);
  if (!value) return null;
  if (!/^\d+$/.test(value) || Number(value) > max) throw new ProtocolError("Pārbaudi skaitliskos laukus.");
  return Number(value);
}
export function changeProtocol(
  gameId: number,
  part: ProtocolPart,
  removeId: number,
  form: FormData,
  actor?: number,
) {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId));
    if (!game) throw new ProtocolError("Spēle nav atrasta.");

    if (removeId) {
      if (part === "result") throw new ProtocolError("Rezultātu nevar dzēst šādi.");
      const table = {
        lineup: s.gameLineups,
        event: s.gameEvents,
        staff: s.gameStaff,
        referee: s.gameReferees,
      }[part];
      const [removed] = await tx
        .delete(table)
        .where(and(eq(table.gameId, gameId), eq(table.id, removeId)))
        .returning();
      if (actor && removed) await audit(tx, actor, getTableName(table), removeId, "delete", removed);
      return;
    }
    const side = game.ourSide;
    const createdAt = Date.now();
    if (part === "result") {
      const status = s.GAME_STATUSES.find((k) => k === field(form, "status"));
      const homeScore = integer(form, "homeScore"),
        awayScore = integer(form, "awayScore"),
        homePenalties = integer(form, "homePenalties"),
        awayPenalties = integer(form, "awayPenalties");
      if (
        !status ||
        (homeScore === null) !== (awayScore === null) ||
        (homePenalties === null) !== (awayPenalties === null) ||
        (homeScore === null && homePenalties !== null)
      )
        throw new ProtocolError("Norādi abu komandu rezultātu vai atstāj abus laukus tukšus.");
      const [result] = await tx
        .update(s.games)
        .set({
          status,
          homeScore,
          awayScore,
          homePenalties,
          awayPenalties,
          attendance: integer(form, "attendance", 1000000),
          round: field(form, "round"),
          extraTime: form.has("extraTime"),
        })
        .where(eq(s.games.id, gameId))
        .returning();
      if (actor) await audit(tx, actor, "games", gameId, "update", game, result);
      return;
    }
    const roleText = field(form, "role");
    if (part === "staff") {
      const staffId = integer(form, "staffId", Number.MAX_SAFE_INTEGER);
      if (!staffId) throw new ProtocolError("Izvēlies darbinieku.");
      const [saved] = await tx
        .insert(s.gameStaff)
        .values({ gameId, side, staffId, roleText, createdAt })
        .returning();
      if (actor) await audit(tx, actor, "game_staff", saved.id, "create", null, saved);
      return;
    }
    if (part === "referee") {
      const name = field(form, "name");
      if (!name) throw new ProtocolError("Norādi tiesneša vārdu.");
      const [saved] = await tx
        .insert(s.gameReferees)
        .values({ gameId, name, roleText, createdAt })
        .returning();
      if (actor) await audit(tx, actor, "game_referees", saved.id, "create", null, saved);
      return;
    }
    const playerId = integer(form, "playerId", Number.MAX_SAFE_INTEGER);
    if (part === "lineup") {
      if (!playerId) throw new ProtocolError("Izvēlies spēlētāju.");
      const isCaptain = form.has("captain");
      if (isCaptain) {
        const [captain] = await tx
          .select()
          .from(s.gameLineups)
          .where(
            and(
              eq(s.gameLineups.gameId, gameId),
              eq(s.gameLineups.side, side),
              eq(s.gameLineups.isCaptain, true),
            ),
          );
        if (captain && captain.playerId !== playerId) throw new ProtocolError("Komandai jau ir kapteinis.");
      }
      const [registered] = await tx
        .select()
        .from(s.entryRosters)
        .where(
          and(
            eq(s.entryRosters.entryId, game.homeEntryId ?? game.awayEntryId!),
            eq(s.entryRosters.playerId, playerId),
          ),
        );
      const values = {
        side,
        number: integer(form, "number") ?? registered?.number ?? null,
        isCaptain,
        isGoalkeeper: form.has("keeper"),
        isStarter: form.get("starter") === "yes",
      };
      const [before] = await tx
        .select()
        .from(s.gameLineups)
        .where(and(eq(s.gameLineups.gameId, gameId), eq(s.gameLineups.playerId, playerId)));
      const [saved] = await tx
        .insert(s.gameLineups)
        .values({ ...values, playerId, gameId, createdAt })
        .onConflictDoUpdate({ target: [s.gameLineups.gameId, s.gameLineups.playerId], set: values })
        .returning();
      if (actor)
        await audit(tx, actor, "game_lineups", saved.id, before ? "update" : "create", before, saved);
      return;
    }
    if (part !== "event") throw new ProtocolError("Nederīga darbība.");
    const kind = s.GAME_EVENT_KINDS.find((value) => value === form.get("kind"));
    const eventSide = s.SIDES.find((value) => value === form.get("side"));
    if (!kind || !eventSide) throw new ProtocolError("Izvēlies komandu un notikumu.");
    const secondPlayerId = integer(form, "secondPlayerId", Number.MAX_SAFE_INTEGER);
    const playerName = field(form, "playerName"),
      secondPlayerName = field(form, "secondPlayerName");
    if ((playerId && playerName) || (secondPlayerId && secondPlayerName))
      throw new ProtocolError("Izvēlies spēlētāju no saraksta vai ieraksti viņa vārdu.");
    if ((playerId || secondPlayerId) && eventSide !== side)
      throw new ProtocolError("Pretinieka spēlētāju norādi ar vārdu.");
    if (secondPlayerId && playerId === secondPlayerId)
      throw new ProtocolError("Izvēlies divus dažādus spēlētājus.");
    const minute = integer(form, "minute"),
      addedMinutes = integer(form, "addedMinutes"),
      second = integer(form, "second", 59);
    if (minute === null && (second !== null || addedMinutes !== null))
      throw new ProtocolError("Norādi arī minūti.");
    const [saved] = await tx
      .insert(s.gameEvents)
      .values({
        gameId,
        kind,
        side: eventSide,
        playerId,
        playerName,
        secondPlayerId,
        secondPlayerName,
        minute,
        addedMinutes,
        second,
        createdAt,
      })
      .returning();
    if (actor) await audit(tx, actor, "game_events", saved.id, "create", null, saved);
  });
}
