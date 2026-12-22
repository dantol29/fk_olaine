"use server";

import { saveCoach, removeCoach } from "@/db/people";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { coaches } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { deleteUploadedPhoto, saveUploadedPhoto } from "@/lib/uploads";

function roles(data: FormData, ids: number[]) {
  return new Map(
    ids.map((id) => [
      id,
      String(data.get("role-" + id) ?? "")
        .trim()
        .slice(0, 100),
    ]),
  );
}

function parseCoachInput(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const position = String(formData.get("position") ?? "").trim();
  const teamIds = formData
    .getAll("teamIds")
    .map(Number)
    .filter((n) => Number.isFinite(n));

  if (!name) return { error: "Vārds, uzvārds ir obligāts." } as const;
  if (!position) return { error: "Amats ir obligāts." } as const;

  return {
    name,
    position,
    isVisible: formData.has("isVisible"),
    teamIds,
  } as const;
}

export async function createCoach(_prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const parsed = parseCoachInput(formData);
  if ("error" in parsed) return parsed;

  const photo = formData.get("photo");
  let photoUrl: string | null = null;
  if (photo instanceof File && photo.size > 0) {
    try {
      photoUrl = await saveUploadedPhoto(photo, "coaches");
    } catch (error) {
      return { error: (error as Error).message };
    }
  }

  const { teamIds, ...coachFields } = parsed;
  await saveCoach({ ...coachFields, photoUrl }, teamIds, undefined, roles(formData, teamIds), actor.id);

  revalidatePath("/admin/coaches");
  revalidatePath("/komandas");
  revalidatePath("/", "layout");
  redirect("/admin/coaches");
}

export async function updateCoach(
  id: number,
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  const actor = await requireAdminSession();

  const parsed = parseCoachInput(formData);
  if ("error" in parsed) return parsed;

  const photo = formData.get("photo");
  const removePhoto = formData.get("removePhoto") === "on";

  const { teamIds, ...coachFields } = parsed;
  const updates: typeof coachFields & { photoUrl?: string | null } = { ...coachFields };

  if (photo instanceof File && photo.size > 0) {
    let newPhotoUrl: string;
    try {
      newPhotoUrl = await saveUploadedPhoto(photo, "coaches");
    } catch (error) {
      return { error: (error as Error).message };
    }
    const [existing] = await db
      .select({ photoUrl: coaches.photoUrl })
      .from(coaches)
      .where(eq(coaches.id, id));
    await deleteUploadedPhoto(existing?.photoUrl ?? null);
    updates.photoUrl = newPhotoUrl;
  } else if (removePhoto) {
    const [existing] = await db
      .select({ photoUrl: coaches.photoUrl })
      .from(coaches)
      .where(eq(coaches.id, id));
    await deleteUploadedPhoto(existing?.photoUrl ?? null);
    updates.photoUrl = null;
  }

  await saveCoach(updates, teamIds, id, roles(formData, teamIds), actor.id);

  revalidatePath("/admin/coaches");
  revalidatePath("/komandas");
  revalidatePath("/", "layout");
  redirect("/admin/coaches");
}

export async function deleteCoach(id: number) {
  const actor = await requireAdminSession();

  const [existing] = await db.select({ photoUrl: coaches.photoUrl }).from(coaches).where(eq(coaches.id, id));
  await removeCoach(id, actor.id);
  await deleteUploadedPhoto(existing?.photoUrl ?? null);
  revalidatePath("/admin/coaches");
  revalidatePath("/komandas");
  revalidatePath("/", "layout");
}
