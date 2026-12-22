"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { saveLogo, clearLogo } from "@/db/logos";
import { requireAdminSession } from "@/lib/auth";
import { saveUploadedPhoto } from "@/lib/uploads";

function parseNames(formData: FormData): string[] {
  const raw = String(formData.get("names") ?? "");
  return [
    ...new Set(
      raw
        .split("\n")
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

export async function createClubLogo(_prevState: { error?: string } | undefined, formData: FormData) {
  await requireAdminSession();

  const names = parseNames(formData);
  if (names.length === 0) return { error: "Jānorāda vismaz viens nosaukums." };

  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return { error: "Logotips ir obligāts." };
  }

  let logoUrl: string;
  try {
    logoUrl = await saveUploadedPhoto(photo, "clubs");
  } catch (error) {
    return { error: (error as Error).message };
  }

  await saveLogo(names, logoUrl);
  revalidatePath("/admin/club-logos");
  redirect("/admin/club-logos");
}

export async function updateClubLogo(
  id: number,
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  await requireAdminSession();

  const names = parseNames(formData);
  if (names.length === 0) return { error: "Jānorāda vismaz viens nosaukums." };

  const photo = formData.get("photo");

  if (photo instanceof File && photo.size > 0) {
    let newLogoUrl: string;
    try {
      newLogoUrl = await saveUploadedPhoto(photo, "clubs");
    } catch (error) {
      return { error: (error as Error).message };
    }
    await saveLogo(names, newLogoUrl, id);
  } else await saveLogo(names, undefined, id);
  revalidatePath("/admin/club-logos");
  redirect("/admin/club-logos");
}

export async function deleteClubLogo(id: number) {
  await requireAdminSession();

  await clearLogo(id);
  revalidatePath("/admin/club-logos");
}
