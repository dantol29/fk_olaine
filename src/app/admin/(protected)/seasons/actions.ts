"use server";
import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/auth";
import { createSeason, activateSeason } from "@/db/seasons";
import { db } from "@/db/client";
import { championships } from "@olaine/database/schema";
import { eq } from "drizzle-orm";

export async function changeSeason(
  kind: "sport" | "season" | "activate" | "competition",
  id: number,
  _state: unknown,
  data: FormData,
) {
  const actor = await requireAdminSession();
  const name = String(data.get("name") ?? "").trim();
  if (kind !== "activate" && (!name || name.length > 100))
    return { error: "Ievadi nosaukumu līdz 100 rakstzīmēm." };
  try {
    if (kind === "activate") await activateSeason(id, actor.id);
    else if (kind === "sport") {
      const first = String(data.get("first") ?? "").trim();
      if (!first || first.length > 60) return { error: "Norādi pirmo sezonu." };
      await createSeason(0, first, false, name, actor.id);
    } else if (kind === "season") await createSeason(id, name, data.has("copy"), undefined, actor.id);
    else if (kind === "competition") {
      const seasonId = Number(data.get("seasonId"));
      const values = {
        name,
        isFriendly: data.has("friendly"),
        isScoreless: data.has("scoreless"),
        isCurrent: data.has("current"),
      };
      if (id) await db.update(championships).set(values).where(eq(championships.id, id));
      else await db.insert(championships).values({ ...values, seasonId, createdAt: Date.now() });
    } else return { error: "Nederīga darbība." };
  } catch {
    return { error: "Neizdevās saglabāt. Pārbaudi, vai šāds nosaukums jau nav izmantots." };
  }
  revalidatePath("/", "layout");
  return { message: "Saglabāts" };
}
