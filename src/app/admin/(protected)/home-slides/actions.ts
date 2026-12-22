"use server";

import {photo} from "@/db/content";
import { eq,max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db/client";
import { homePhotos,photos } from "@olaine/database/schema";
import { requireAdminSession } from "@/lib/auth";
import { getSiteSettings } from "@/lib/site-settings";
import { deleteUploadedPhoto, saveUploadedPhoto } from "@/lib/uploads";

function refreshSlides() {
  revalidatePath("/");
  revalidatePath("/admin/home-slides");
}

export async function addHomeSlide(_state: { error?: string; success?: boolean } | undefined, data: FormData) {
  await requireAdminSession();
  const image = data.get("image");
  if (!(image instanceof File) || !image.size) return { error: "Izvēlies attēlu." };
  let url: string;
  try {
    url = await saveUploadedPhoto(image, "home-slides");
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Neizdevās augšupielādēt attēlu." };
  }
  try {
    await getSiteSettings(); // Ensure the singleton row exists before updating it.
    await db.transaction(async (tx) => {
      const [last]=await tx.select({position:max(homePhotos.position)}).from(homePhotos);
      await tx.insert(homePhotos).values({photoId:await photo(tx,url),position:(last.position??-1)+1,createdAt:Date.now()});
    });
  } catch (error) {
    await deleteUploadedPhoto(url);
    console.error("Failed to save homepage image", error);
    return { error: "Neizdevās saglabāt attēlu. Lūdzu, mēģini vēlreiz." };
  }
  refreshSlides();
  return { success: true };
}

export async function removeHomeSlide(data: FormData) {
  await requireAdminSession();
  const image = String(data.get("image") ?? "");
  if (!image || /[\r\n]/.test(image)) throw new Error("Nederīgs attēls.");
  const removed = await db.transaction(async (tx) => {
    const [row]=await tx.select().from(photos).where(eq(photos.url,image));
    if(!row)return false;
    const deleted=await tx.delete(homePhotos).where(eq(homePhotos.photoId,row.id)).returning();
    return deleted.length>0;
  });
  // Only remove files belonging to this gallery; other references remain untouched.
  if (removed && /^\/uploads\/home-slides\/[a-f0-9-]+\.(jpg|png|webp)$/.test(image)) await deleteUploadedPhoto(image);
  refreshSlides();
}
