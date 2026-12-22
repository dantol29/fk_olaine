"use server";

import { saveTeam, removeTeam } from "@/db/people";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { teams } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";

export async function createTeam(_prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nosaukums ir obligāts." };

  const sort = Number(formData.get("sort") ?? 0);
  if (!Number.isInteger(sort) || sort < -2147483648 || sort > 2147483647)
    return { error: "Secībai jābūt veselam skaitlim." };

  const isMain = formData.get("isMain") === "on";
  const sportId = Number(formData.get("sportId"));
  const gender = formData.get("gender");
  if (
    !Number.isSafeInteger(sportId) ||
    sportId < 1 ||
    (gender !== "male" && gender !== "female" && gender !== "mixed")
  )
    return { error: "Pārbaudi sporta veidu un grupu." };
  try {
    await saveTeam(
      name,
      sort,
      isMain,
      undefined,
      { sportId, gender, isActive: formData.has("isActive") },
      actor.id,
    );
  } catch {
    return { error: "Neizdevās saglabāt komandu. Pārbaudi nosaukumu un sporta veidu." };
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin/teams");
  revalidatePath("/komandas");
  revalidatePath("/speles");
  revalidatePath("/treninji");
  revalidatePath("/kalendars");
  revalidatePath("/admin", "layout");
  redirect("/admin/teams");
}

export async function updateTeam(id: number, _prevState: { error?: string } | undefined, formData: FormData) {
  const actor = await requireAdminSession();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nosaukums ir obligāts." };

  const sort = Number(formData.get("sort") ?? 0);
  if (!Number.isInteger(sort) || sort < -2147483648 || sort > 2147483647)
    return { error: "Secībai jābūt veselam skaitlim." };

  const isMain = formData.get("isMain") === "on";
  const existing = await db
    .select()
    .from(teams)
    .where(eq(teams.id, id))
    .then((rows) => rows[0]);
  if (!existing) return { error: "Komanda nav atrasta." };
  const sportId = Number(formData.get("sportId"));
  const gender = formData.get("gender");
  if (
    !Number.isSafeInteger(sportId) ||
    sportId < 1 ||
    (gender !== "male" && gender !== "female" && gender !== "mixed")
  )
    return { error: "Pārbaudi sporta veidu un grupu." };
  try {
    await saveTeam(name, sort, isMain, id, { sportId, gender, isActive: formData.has("isActive") }, actor.id);
  } catch {
    return { error: "Neizdevās saglabāt komandu. Pārbaudi nosaukumu un sporta veidu." };
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin/teams");
  revalidatePath("/komandas");
  revalidatePath("/speles");
  revalidatePath("/treninji");
  revalidatePath("/kalendars");
  revalidatePath("/admin", "layout");
  redirect("/admin/teams");
}

export async function deleteTeam(id: number) {
  const actor = await requireAdminSession();

  await removeTeam(id, actor.id);
  revalidatePath("/", "layout");
  revalidatePath("/admin/teams");
  revalidatePath("/komandas");
}
