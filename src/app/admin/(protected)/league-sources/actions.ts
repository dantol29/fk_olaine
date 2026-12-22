"use server";

import { saveFeed, removeFeed } from "@/db/competitions";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { leagueSources } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { saveUploadedPhoto } from "@/lib/uploads";

async function leagueLogo(formData: FormData, existing: string | null = null) {
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) return saveUploadedPhoto(file, "leagues");
  return formData.get("removeLogo") === "on" ? null : existing;
}

function parseLeagueSourceInput(formData: FormData) {
  const teamId = Number(formData.get("teamId"));
  const label = String(formData.get("label") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const standingsUrl = String(formData.get("standingsUrl") ?? "").trim();
  const topScorersUrl = String(formData.get("topScorersUrl") ?? "").trim();
  const displayOrderRaw = String(formData.get("displayOrder") ?? "").trim();
  const displayOrder = displayOrderRaw ? Number(displayOrderRaw) : 0;

  if (!teamId) return { error: "Jāizvēlas komanda." } as const;
  if (!label) return { error: "Nosaukums ir obligāts." } as const;
  if (!url) return { error: "URL ir obligāts." } as const;
  if (!Number.isInteger(displayOrder)) return { error: "Secībai jābūt veselam skaitlim." } as const;

  try {
    new URL(url);
  } catch {
    return { error: "Nederīgs spēļu saraksta URL." } as const;
  }

  if (standingsUrl) {
    try {
      new URL(standingsUrl);
    } catch {
      return { error: "Nederīgs tabulas URL." } as const;
    }
  }

  if (topScorersUrl) {
    try {
      new URL(topScorersUrl);
    } catch {
      return { error: "Nederīgs vārtu guvēju URL." } as const;
    }
  }

  return {
    teamId,
    label,
    url,
    standingsUrl: standingsUrl || null,
    topScorersUrl: topScorersUrl || null,
    displayOrder,
    isScheduled: formData.has("scheduled"),
  } as const;
}

export async function createLeagueSource(_prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const parsed = parseLeagueSourceInput(formData);
  if ("error" in parsed) return parsed;

  let logoUrl: string | null;
  try {
    logoUrl = await leagueLogo(formData);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Neizdevās saglabāt logo." };
  }
  await saveFeed({ ...parsed, logoUrl }, undefined, actor.id);
  revalidatePath("/admin/league-sources");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect("/admin/league-sources");
}

export async function updateLeagueSource(
  id: number,
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  const actor = await requireAdminSession();

  const parsed = parseLeagueSourceInput(formData);
  if ("error" in parsed) return parsed;

  const [source] = await db.select().from(leagueSources).where(eq(leagueSources.id, id));
  if (!source) return { error: "Līgas avots nav atrasts." };
  let logoUrl: string | null;
  try {
    logoUrl = await leagueLogo(formData, source.logoUrl);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Neizdevās saglabāt logo." };
  }
  await saveFeed({ ...parsed, logoUrl }, id, actor.id);
  revalidatePath("/admin/league-sources");
  revalidatePath("/speles");
  revalidatePath("/");
  redirect("/admin/league-sources");
}

export async function deleteLeagueSource(id: number) {
  const actor = await requireAdminSession();

  await removeFeed(id, actor.id);
  revalidatePath("/admin/league-sources");
  revalidatePath("/speles");
  revalidatePath("/");
}
