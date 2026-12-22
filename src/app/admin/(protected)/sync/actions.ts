"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import * as s from "@olaine/database/schema";
import { db } from "@/db/client";
import { audit } from "@/db/audit";
import { leagueSources } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { decideProposal, refreshReport, withRun, SyncError } from "@/db/sync";
import { syncLeagueSource } from "@/lib/league-sync";

async function perform(work: (actor: number) => Promise<string>) {
  const user = await requireAdminSession();
  try {
    const message = await work(user.id);
    revalidatePath("/", "layout");
    return { message };
  } catch (e) {
    revalidatePath("/admin/sync");
    return { error: e instanceof SyncError ? e.message : "Neizdevās. Pārbaudi avotu un mēģini vēlreiz." };
  }
}
export async function decide(id: number, accept: boolean, expected: string) {
  return perform(async (actor) => {
    const result = await decideProposal(actor, id, accept, expected);
    return result === "outdated" ? "Spēle jau mainīta. Priekšlikums novecojis." : "Saglabāts.";
  });
}
export async function refreshOpponent(id: number) {
  return perform(async (actor) => {
    await withRun((run) => refreshReport(id, run, actor));
    return "Protokols atjaunināts.";
  });
}
export async function runSource(id: number) {
  return perform(async (actor) => {
    const [source] = await db.select().from(leagueSources).where(eq(leagueSources.id, id));
    if (!source?.url || !source.isScheduled || !source.activeSeason)
      throw new SyncError("Avots nav pieejams.");
    return withRun(async (run) => {
      const result = await syncLeagueSource(source, run, actor);
      if (result.error) throw new SyncError(result.error);
      await db
        .update(s.syncRuns)
        .set({
          addedCount: result.imported,
          autoChangedCount: result.updatedScores,
          proposalsCount: result.reviewNeeded.length,
        })
        .where(eq(s.syncRuns.id, run));
      return (
        "Jaunas spēles " +
        result.imported +
        " · Rezultāti " +
        result.updatedScores +
        " · Pārskatīt " +
        result.reviewNeeded.length
      );
    });
  });
}
export async function restore(id: number, kind: "source" | "game") {
  return perform(async (actor) =>
    db.transaction(async (tx) => {
      if (kind === "game") {
        const [row] = await tx.delete(s.syncIgnoredGames).where(eq(s.syncIgnoredGames.id, id)).returning();
        if (row) await audit(tx, actor, "sync_ignored_games", id, "delete", row);
      } else {
        const [row] = await tx
          .update(s.sources)
          .set({ isEnabled: true })
          .where(and(eq(s.sources.id, id), eq(s.sources.type, "lff"), eq(s.sources.isEnabled, false)))
          .returning();
        if (row) await audit(tx, actor, "sources", id, "update", { isEnabled: false }, { isEnabled: true });
      }
      return "Atjaunots.";
    }),
  );
}
