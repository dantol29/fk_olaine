import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { homePhotos, photos } from "@olaine/database/schema";

export async function getHomeSlides(): Promise<string[]> {
  const rows = await db
    .select({ url: photos.url })
    .from(homePhotos)
    .innerJoin(photos, eq(photos.id, homePhotos.photoId))
    .orderBy(homePhotos.position);
  return rows.map((row) => row.url);
}
