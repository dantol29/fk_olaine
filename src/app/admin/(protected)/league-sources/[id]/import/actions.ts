"use server";

import { importGames } from "@/db/competitions";
import { venue } from "@/db/content";
import { audit } from "@/db/audit";
import { games as cards } from "@/db/queries";
import { and } from "drizzle-orm";
import { games, syncProposals } from "@olaine/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { leagueSources } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";

type SelectedFixture = {
  externalId?: string | null;
  protocolUrl?: string | null;
  homeTeam: string;
  awayTeam: string;
  date: string;
  startTime: string;
  location: string;
  homeScore: number | null;
  awayScore: number | null;
};

type LffGameUpdate = {
  id: number;
  startTime: string;
  location: string;
  homeScore: number | null;
  awayScore: number | null;
};

function knownScores(value: { homeScore: number | null; awayScore: number | null }) {
  return typeof value.homeScore === "number" &&
    typeof value.awayScore === "number" &&
    Number.isSafeInteger(value.homeScore) &&
    value.homeScore >= 0 &&
    Number.isSafeInteger(value.awayScore) &&
    value.awayScore >= 0
    ? { homeScore: value.homeScore, awayScore: value.awayScore }
    : {};
}

function addMinutes(time: string, minutes: number): string {
  const [hour, minute] = time.split(":").map(Number);
  const total = hour * 60 + minute + minutes;
  const wrappedHour = Math.floor(total / 60) % 24;
  const remMinute = total % 60;
  return `${String(wrappedHour).padStart(2, "0")}:${String(remMinute).padStart(2, "0")}`;
}

export async function confirmImport(sourceId: number, formData: FormData) {
  const user = await requireAdminSession();

  const [source] = await db.select().from(leagueSources).where(eq(leagueSources.id, sourceId));
  if (!source) throw new Error("Līgas avots nav atrasts.");

  const selections = formData.getAll("selected").map((value) => JSON.parse(String(value)) as SelectedFixture);

  if (selections.length > 0) {
    await importGames(
      selections.map((fixture) => ({
        teamId: source.teamId,
        leagueSourceId: source.id,
        externalId: fixture.externalId,
        protocolUrl: fixture.protocolUrl,
        homeTeam: fixture.homeTeam,
        awayTeam: fixture.awayTeam,
        ...knownScores(fixture),
        date: fixture.date,
        startTime: fixture.startTime,
        endTime: addMinutes(fixture.startTime, 90),
        location: fixture.location,
        source: "lff" as const,
        league: source.label,
        createdAt: Date.now(),
      })),
      user.id,
    );
  }

  revalidatePath("/admin/games");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect("/admin/games");
}

/** Overwrites the local start time/location for already-imported games with
 *  whatever LFF currently shows for them — for the rows the import screen
 *  flagged as "dati atšķiras". Only ever touches games the admin explicitly
 *  submitted (built from the diff shown on that screen), never inserts or
 *  deletes anything. */
export async function applyLffChanges(sourceId: number, formData: FormData) {
  const user = await requireAdminSession();

  const updates = JSON.parse(String(formData.get("updates") ?? "[]")) as LffGameUpdate[];

  for (const update of updates) {
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(cards)
        .where(and(eq(cards.id, update.id), eq(cards.leagueSourceId, sourceId)));
      if (!before) throw new Error("Spēle nav saistīta ar šo avotu.");
      const [after] = await tx
        .update(games)
        .set({
          startTime: update.startTime,
          endTime: addMinutes(update.startTime, 90),
          venueId: await venue(tx, update.location),
          ...knownScores(update),
        })
        .where(eq(games.id, update.id))
        .returning();
      await tx
        .update(syncProposals)
        .set({ status: "outdated", resolvedAt: Date.now() })
        .where(
          and(
            eq(syncProposals.sourceId, sourceId),
            eq(syncProposals.gameId, update.id),
            eq(syncProposals.status, "open"),
          ),
        );
      await audit(tx, user.id, "games", update.id, "update", before, after, sourceId);
    });
  }

  revalidatePath("/admin/games");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect(`/admin/league-sources/${sourceId}/import`);
}
