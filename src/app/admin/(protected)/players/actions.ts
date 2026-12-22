"use server";

import { savePlayer, removePlayer } from "@/db/people";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { players } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { deleteUploadedPhoto, saveUploadedPhoto } from "@/lib/uploads";
import { isNationality } from "@/lib/nationality";

function parsePlayerInput(formData: FormData) {
  const nationality =
    String(formData.get("nationality") ?? "LV")
      .trim()
      .toUpperCase() || "LV";
  if (!isNationality(nationality)) return { error: "Nederīga pilsonība." } as const;
  const name = String(formData.get("name") ?? "").trim();
  const position = String(formData.get("position") ?? "").trim() || "defender";
  if (position && !["goalkeeper", "defender", "midfielder", "forward"].includes(position))
    return { error: "Nederīga spēlētāja pozīcija." } as const;
  const birthdate = String(formData.get("birthdate") ?? "").trim();
  const teamIds = formData
    .getAll("teamIds")
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const numberRaw = String(formData.get("number") ?? "").trim();
  const number = numberRaw === "" ? null : Number(numberRaw);

  if (!name) return { error: "Vārds, uzvārds ir obligāts." } as const;
  if (!birthdate) return { error: "Dzimšanas datums ir obligāts." } as const;
  const status = formData.get("status");
  if (status !== "active" && status !== "former" && status !== "external")
    return { error: "Nederīgs spēlētāja statuss." } as const;
  const adminNote =
    String(formData.get("adminNote") ?? "")
      .trim()
      .slice(0, 1000) || null;
  if (teamIds.length === 0 && status === "active")
    return { error: "Jāizvēlas vismaz viena komanda." } as const;
  if (number !== null && (!Number.isFinite(number) || number < 0)) {
    return { error: "Numuram jābūt pozitīvam skaitlim." } as const;
  }

  return {
    name,
    birthdate,
    teamIds,
    number,
    position,
    nationality,
    status,
    adminNote,
    isVisible: formData.has("isVisible"),
  } as const;
}

export async function createPlayer(_prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const parsed = parsePlayerInput(formData);
  if ("error" in parsed) return parsed;

  const photo = formData.get("photo");
  let photoUrl: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    try {
      photoUrl = await saveUploadedPhoto(photo, "players");
    } catch (error) {
      return { error: (error as Error).message };
    }
  }

  const { teamIds, ...playerFields } = parsed;
  await savePlayer({ ...playerFields, photoUrl }, teamIds, undefined, actor.id);

  revalidatePath("/", "layout");
  revalidatePath("/admin/players");
  revalidatePath("/komandas");
  revalidatePath("/");
  redirect("/admin/players");
}

export async function updatePlayer(
  id: number,
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  const actor = await requireAdminSession();

  const parsed = parsePlayerInput(formData);
  if ("error" in parsed) return parsed;

  const photo = formData.get("photo");
  const removePhoto = formData.get("removePhoto") === "on";

  const { teamIds, ...playerFields } = parsed;
  const updates: typeof playerFields & { photoUrl?: string | null } = { ...playerFields };

  if (photo instanceof File && photo.size > 0) {
    let newPhotoUrl: string;
    try {
      newPhotoUrl = await saveUploadedPhoto(photo, "players");
    } catch (error) {
      return { error: (error as Error).message };
    }
    const [existing] = await db
      .select({ photoUrl: players.photoUrl })
      .from(players)
      .where(eq(players.id, id));
    await deleteUploadedPhoto(existing?.photoUrl ?? null);
    updates.photoUrl = newPhotoUrl;
  } else if (removePhoto) {
    const [existing] = await db
      .select({ photoUrl: players.photoUrl })
      .from(players)
      .where(eq(players.id, id));
    await deleteUploadedPhoto(existing?.photoUrl ?? null);
    updates.photoUrl = null;
  }

  await savePlayer(updates, teamIds, id, actor.id);

  revalidatePath("/", "layout");
  revalidatePath("/admin/players");
  revalidatePath("/komandas");
  revalidatePath("/");
  redirect("/admin/players");
}

export async function deletePlayer(id: number) {
  const actor = await requireAdminSession();

  const [existing] = await db.select({ photoUrl: players.photoUrl }).from(players).where(eq(players.id, id));
  await removePlayer(id, actor.id);
  await deleteUploadedPhoto(existing?.photoUrl ?? null);
  revalidatePath("/", "layout");
  revalidatePath("/admin/players");
  revalidatePath("/komandas");
  revalidatePath("/");
}
