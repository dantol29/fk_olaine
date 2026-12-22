"use server";

import { saveGame, removeGame } from "@/db/competitions";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { listFeeds, leagueSources } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";

async function parseGameInput(formData: FormData) {
  const teamId = Number(formData.get("teamId"));
  const ourSide = formData.get("ourSide");
  if (ourSide !== "home" && ourSide !== "away") return { error: "Izvēlies FK Olaine spēles pusi." } as const;
  const homeTeam = String(formData.get("homeTeam") ?? "").trim();
  const awayTeam = String(formData.get("awayTeam") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const startTime = String(formData.get("startTime") ?? "").trim();
  const endTime = String(formData.get("endTime") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const league = String(formData.get("league") ?? "").trim();
  const leagueSourceValue = String(formData.get("leagueSourceId") ?? "").trim();
  const leagueSourceId = leagueSourceValue ? Number(leagueSourceValue) : null;
  let selectedLeague: Awaited<ReturnType<typeof listFeeds>>[number] | undefined;
  if (leagueSourceId !== null) {
    if (!Number.isSafeInteger(leagueSourceId) || leagueSourceId <= 0)
      return { error: "Nederīgs līgas avots." } as const;
    [selectedLeague] = await db.select().from(leagueSources).where(eq(leagueSources.id, leagueSourceId));
    if (!selectedLeague || selectedLeague.teamId !== teamId)
      return { error: "Līgas avotam jāatbilst izvēlētajai komandai." } as const;
  }
  const notes = String(formData.get("notes") ?? "").trim();
  const homeInput = String(formData.get("homeScore") ?? "").trim();
  const awayInput = String(formData.get("awayScore") ?? "").trim();
  if (!!homeInput !== !!awayInput)
    return { error: "Ievadi abu komandu rezultātu vai atstāj abus laukus tukšus." } as const;
  if (
    [homeInput, awayInput].some(
      (value) => value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))),
    )
  ) {
    return { error: "Rezultātam jābūt veselam, nenegatīvam skaitlim." } as const;
  }

  if (!teamId) return { error: "Jāizvēlas komanda." } as const;
  if (!homeTeam) return { error: "Mājinieki ir obligāti." } as const;
  if (!awayTeam) return { error: "Viesi ir obligāti." } as const;
  if (!date) return { error: "Datums ir obligāts." } as const;
  if (!startTime) return { error: "Sākuma laiks ir obligāts." } as const;
  if (!endTime) return { error: "Beigu laiks ir obligāts." } as const;
  if (!location) return { error: "Vieta ir obligāta." } as const;

  return {
    teamId,
    ourSide,
    homeTeam,
    awayTeam,
    date,
    startTime,
    endTime,
    location,
    leagueSourceId,
    league: selectedLeague?.label ?? (league || null),
    notes: notes || null,
    homeScore: homeInput ? Number(homeInput) : null,
    awayScore: awayInput ? Number(awayInput) : null,
  } as const;
}

export async function createGame(_prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const parsed = await parseGameInput(formData);
  if ("error" in parsed) return parsed;

  await saveGame(parsed, undefined, actor.id);
  revalidatePath("/admin/games");
  revalidatePath("/kalendars");
  revalidatePath("/admin/calendar");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect("/admin/games");
}

export async function updateGame(id: number, _prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const parsed = await parseGameInput(formData);
  if ("error" in parsed) return parsed;

  await saveGame(parsed, id, actor.id);
  revalidatePath("/admin/games");
  revalidatePath("/kalendars");
  revalidatePath("/admin/calendar");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect("/admin/games");
}

export async function deleteGame(id: number) {
  const actor = await requireAdminSession();

  await removeGame(id, actor.id);
  revalidatePath("/admin/games");
  revalidatePath("/kalendars");
  revalidatePath("/admin/calendar");
  revalidatePath("/speles");
  revalidatePath("/");
}
