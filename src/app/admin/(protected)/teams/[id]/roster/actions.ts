"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db/client";
import * as s from "@olaine/database/schema";
import { photo } from "@/db/content";
import { audit } from "@/db/audit";
import { requireAdminSession } from "@/lib/auth";
import { saveUploadedPhoto, deleteUploadedPhoto } from "@/lib/uploads";

export async function rosterChange(
  teamId: number,
  seasonId: number,
  playerId: number,
  _state: unknown,
  data: FormData,
) {
  const actor = await requireAdminSession();
  const adding = playerId === 0;
  if (adding) playerId = Number(data.get("player"));
  const raw = String(data.get("number") ?? "").trim();
  const number = raw ? Number(raw) : null;
  const position = String(data.get("position") ?? "") || null;
  if (
    !Number.isSafeInteger(playerId) ||
    playerId < 1 ||
    (number !== null && (!Number.isInteger(number) || number < 0 || number > 999)) ||
    (position && !["goalkeeper", "defender", "midfielder", "forward"].includes(position))
  )
    return { error: "Pārbaudi spēlētāju, numuru un pozīciju." };
  let url: string | undefined;
  const file = data.get("photo");
  if (file instanceof File && file.size) {
    try {
      url = await saveUploadedPhoto(file, "players");
    } catch {
      return { error: "Izvēlies JPEG, PNG vai WebP attēlu līdz 5 MB." };
    }
  }
  try {
    await db.transaction(async (tx) => {
      const [season] = await tx
        .select({ id: s.seasons.id })
        .from(s.seasons)
        .innerJoin(s.teams, eq(s.teams.sportId, s.seasons.sportId))
        .where(and(eq(s.teams.id, teamId), eq(s.seasons.id, seasonId)));
      if (!season) throw new Error("Season mismatch");
      const membership = and(
        eq(s.teamRosters.playerId, playerId),
        eq(s.teamRosters.teamId, teamId),
        eq(s.teamRosters.seasonId, seasonId),
      );
      const [before] = await tx.select().from(s.teamRosters).where(membership);
      if (adding) {
        await tx
          .insert(s.teamRosters)
          .values({ teamId, seasonId, playerId, createdAt: Date.now() })
          .onConflictDoUpdate({
            target: [s.teamRosters.playerId, s.teamRosters.teamId, s.teamRosters.seasonId],
            set: { hasLeft: false },
          });
      } else {
        const [updated] = await tx
          .update(s.teamRosters)
          .set({
            number,
            position,
            hasLeft: data.has("left"),
            photoId: url ? await photo(tx, url) : data.has("removePhoto") ? null : undefined,
          })
          .where(
            and(
              eq(s.teamRosters.playerId, playerId),
              eq(s.teamRosters.teamId, teamId),
              eq(s.teamRosters.seasonId, seasonId),
            ),
          )
          .returning();
        if (!updated) throw new Error("Missing membership");
      }
      const [saved] = await tx.select().from(s.teamRosters).where(membership);
      await audit(tx, actor.id, "team_rosters", saved.id, before ? "update" : "create", before, saved);
    });
  } catch {
    if (url) await deleteUploadedPhoto(url);
    return { error: "Sastāvu neizdevās saglabāt. Pārlādē lapu un pārbaudi sezonu." };
  }
  revalidatePath("/", "layout");
  return { message: "Saglabāts" };
}
