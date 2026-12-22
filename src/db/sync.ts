import { and, eq, sql } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { db } from "./client";
import { audit } from "./audit";
import { venue } from "./content";
import { games } from "./queries";
import { fetchLffHtml } from "@/lib/lff-fetch";
import { parseReport } from "@/lib/opponent-report";
export class SyncError extends Error {}
type Schedule = { date: string; startTime: string; location: string };
const schedule = (r: Schedule) =>
  JSON.stringify({ date: r.date, startTime: r.startTime, location: r.location });
export async function proposeSchedule(sourceId: number, gameId: number, before: Schedule, after: Schedule) {
  const subjectKey = "game:" + gameId,
    kind = "schedule",
    beforeJson = schedule(before),
    now = Date.now();
  return db.transaction(async (tx) => {
    const [source] = await tx.select().from(s.sources).where(eq(s.sources.id, sourceId));
    if (!source?.isEnabled) return false;
    const [alias] = await tx
      .select({ name: s.venues.name })
      .from(s.venueAliases)
      .innerJoin(s.venues, eq(s.venueAliases.ownerId, s.venues.id))
      .where(and(eq(s.venueAliases.kind, "name"), eq(s.venueAliases.value, after.location)));
    const afterJson = schedule({ ...after, location: alias?.name ?? after.location });
    const [last] = await tx
      .select()
      .from(s.syncProposals)
      .where(
        and(
          eq(s.syncProposals.sourceId, sourceId),
          eq(s.syncProposals.subjectKey, subjectKey),
          eq(s.syncProposals.kind, kind),
        ),
      )
      .orderBy(sql`id desc`)
      .limit(1);
    if (beforeJson === afterJson) {
      if (last?.status === "open")
        await tx
          .update(s.syncProposals)
          .set({ status: "outdated", resolvedAt: now })
          .where(eq(s.syncProposals.id, last.id));
      return false;
    }
    if (last?.status === "rejected" && last.afterJson === afterJson && last.beforeJson === beforeJson)
      return false;
    const values = { message: "Mainīts spēles laiks vai vieta", beforeJson, afterJson, lastSeenAt: now };
    if (last?.status === "open")
      await tx.update(s.syncProposals).set(values).where(eq(s.syncProposals.id, last.id));
    else
      await tx
        .insert(s.syncProposals)
        .values({ ...values, sourceId, subjectKey, kind, gameId, createdAt: now });
    return true;
  });
}
export async function decideProposal(user: number, id: number, accept: boolean, expected: string) {
  return db.transaction(async (tx) => {
    const [proposal] = await tx
      .select()
      .from(s.syncProposals)
      .where(and(eq(s.syncProposals.id, id), eq(s.syncProposals.status, "open")));
    if (!proposal || proposal.afterJson !== expected)
      throw new SyncError("Priekšlikums mainījies. Atjauno lapu.");
    const [source] = await tx.select().from(s.sources).where(eq(s.sources.id, proposal.sourceId));
    if (!source?.isEnabled) throw new SyncError("Avots ir atslēgts.");
    const [game] = proposal.gameId
      ? await tx
          .select()
          .from(games)
          .where(and(eq(games.id, proposal.gameId), eq(games.leagueSourceId, proposal.sourceId)))
      : [];
    let status: "applied" | "rejected" | "outdated" = "rejected";
    if (accept) {
      if (proposal.kind !== "schedule") throw new SyncError("Neatbalstīts priekšlikuma veids.");
      if (!game || schedule(game) !== proposal.beforeJson) status = "outdated";
      else {
        const next = JSON.parse(expected) as Schedule;
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(next.date) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(next.startTime) ||
          !next.location.trim()
        )
          throw new SyncError("Nepareizi spēles dati.");
        const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
        const duration = (minutes(game.endTime) - minutes(game.startTime) + 1440) % 1440 || 90;
        const end = (minutes(next.startTime) + duration) % 1440;
        const values = {
          date: next.date,
          startTime: next.startTime,
          endTime: [Math.floor(end / 60), end % 60].map((n) => String(n).padStart(2, "0")).join(":"),
          venueId: await venue(tx, next.location),
        };
        await tx.update(s.games).set(values).where(eq(s.games.id, game.id));
        await audit(tx, user, "games", game.id, "update", JSON.parse(proposal.beforeJson!), next, source.id);
        status = "applied";
      }
    }
    await tx
      .update(s.syncProposals)
      .set({ status, resolvedAt: Date.now() })
      .where(eq(s.syncProposals.id, id));
    await audit(tx, user, "sync_proposals", id, "update", { status: "open" }, { status });
    return status;
  });
}

export async function trackedHtml(
  runId: number,
  sourceId: number,
  url: string,
  purpose: "list" | "protocol",
) {
  const start = Date.now();
  let bytes: number | undefined;
  const parsed = new URL(url);
  let outcome: typeof s.syncRequests.$inferInsert.outcome = "network_error",
    httpStatus: number | undefined;
  try {
    if (
      parsed.protocol !== "https:" ||
      !["lff.lv", "www.lff.lv"].includes(parsed.hostname) ||
      parsed.port ||
      parsed.username ||
      parsed.password ||
      (purpose === "protocol" && !parsed.pathname.startsWith("/speles/"))
    ) {
      outcome = "refused";
      throw new SyncError("Neatļauta LFF adrese.");
    }
    const html = await fetchLffHtml(url, purpose === "list" ? "fixtures" : "protocol");
    bytes = Buffer.byteLength(html);
    outcome = "ok";
    return html;
  } catch (e) {
    const status = String(e).match(/HTTP (\d{3})/);
    if (status) {
      httpStatus = Number(status[1]);
      outcome = "http_error";
    } else if (String(e).includes("large")) outcome = "too_large";
    throw e;
  } finally {
    await db.insert(s.syncRequests).values({
      runId,
      sourceId,
      purpose,
      host: parsed.hostname,
      path: parsed.pathname,
      startedAt: start,
      createdAt: start,
      durationMs: Date.now() - start,
      outcome,
      httpStatus,
      responseBytes: bytes,
      errorCode: outcome === "refused" ? "outside_source" : outcome === "network_error" ? "network" : null,
    });
  }
}
export async function refreshReport(linkId: number, runId: number, user: number | null = null) {
  const [row] = await db
    .select({
      link: s.gameSources,
      home: games.homeTeam,
      away: games.awayTeam,
      side: games.ourSide,
      homeId: games.homeOpponentId,
      awayId: games.awayOpponentId,
    })
    .from(s.gameSources)
    .innerJoin(s.sources, eq(s.gameSources.sourceId, s.sources.id))
    .innerJoin(games, and(eq(games.id, s.gameSources.gameId), eq(games.leagueSourceId, s.sources.id)))
    .where(and(eq(s.gameSources.id, linkId), eq(s.sources.type, "lff"), eq(s.sources.isEnabled, true)));
  if (!row?.link.url) throw new SyncError("Nav LFF spēles saites. Sinhronizē līgas avotu.");
  const { link } = row,
    triedAt = Date.now();
  let data: string | undefined;
  try {
    const html = await trackedHtml(runId, link.sourceId, row.link.url, "protocol");
    const side = row.side === "home" ? "away" : "home";
    const owner = side === "home" ? row.homeId : row.awayId;
    const aliases = owner
      ? await db
          .select({ name: s.opponentAliases.value })
          .from(s.opponentAliases)
          .where(and(eq(s.opponentAliases.ownerId, owner), eq(s.opponentAliases.kind, "name")))
      : [];
    data = JSON.stringify(
      parseReport(
        html,
        side,
        row[side],
        aliases.map((a) => a.name),
      ),
    );
  } finally {
    await db.transaction(async (tx) => {
      const [still] = await tx
        .select()
        .from(s.gameSources)
        .where(and(eq(s.gameSources.id, linkId), eq(s.gameSources.url, row.link.url!)));
      if (!still) return;
      const values = data ? { data, triedAt, readAt: Date.now() } : { triedAt };
      await tx
        .insert(s.opponentProtocols)
        .values({ ...values, gameSourceId: linkId, createdAt: triedAt })
        .onConflictDoUpdate({ target: s.opponentProtocols.gameSourceId, set: values });
      if (data)
        await audit(
          tx,
          user,
          "opponent_protocols",
          linkId,
          "update",
          null,
          { gameId: link.gameId, readAt: values.readAt },
          link.sourceId,
        );
    });
  }
}
export async function withRun<T>(work: (runId: number) => Promise<T>) {
  const startedAt = Date.now();
  const [run] = await db
    .insert(s.syncRuns)
    .values({ startedAt, status: "running", createdAt: startedAt })
    .returning();
  try {
    const result = await work(run.id);
    await db
      .update(s.syncRuns)
      .set({ status: "success", finishedAt: Date.now() })
      .where(eq(s.syncRuns.id, run.id));
    return result;
  } catch (e) {
    await db
      .update(s.syncRuns)
      .set({
        status: "error",
        finishedAt: Date.now(),
        errorText: e instanceof SyncError ? e.message : "Ielāde neizdevās.",
      })
      .where(eq(s.syncRuns.id, run.id));
    throw e;
  }
}
