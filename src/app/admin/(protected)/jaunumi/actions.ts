"use server";

import {saveArticle} from "@/db/content";
import {articles as records} from "@olaine/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { articles } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { parseArticleInput } from "@/lib/article-input";
import { deleteUploadedPhoto, saveUploadedPhoto } from "@/lib/uploads";

/** Appends "-2", "-3", etc. until the slug doesn't collide with another
 *  article — so two articles with the same (or similarly-worded) title
 *  never fight over one URL, with no admin input needed. */
async function ensureUniqueSlug(baseSlug: string, excludeId?: number): Promise<string> {
  let candidate = baseSlug;
  for (let suffix = 2; ; suffix++) {
    const [existing] = await db
      .select({ id: articles.id })
      .from(articles)
      .where(eq(articles.slug, candidate));
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${baseSlug}-${suffix}`;
  }
}

function parseHighlightFiles(formData: FormData): File[] {
  return formData
    .getAll("highlights")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
}

export async function createArticle(
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  await requireAdminSession();

  const parsed = parseArticleInput(formData);
  if ("error" in parsed) return parsed;

  const { baseSlug, ...articleFields } = parsed;
  const slug = await ensureUniqueSlug(baseSlug);

  const image = formData.get("image");
  if (!(image instanceof File) || image.size === 0) {
    return { error: "Attēls ir obligāts." };
  }
  let imageUrl: string;
  try {
    imageUrl = await saveUploadedPhoto(image, "articles");
  } catch (error) {
    return { error: (error as Error).message };
  }

  const highlightFiles = parseHighlightFiles(formData);
  const highlightUrls: string[] = [];
  try {
    for (const file of highlightFiles) {
      highlightUrls.push(await saveUploadedPhoto(file, "articles"));
    }
  } catch (error) {
    return { error: (error as Error).message };
  }

  await saveArticle({...articleFields,image:imageUrl,highlights:highlightUrls.join("\n")||null},{slug});

  revalidatePath("/admin/jaunumi");
  revalidatePath("/jaunumi");
  revalidatePath("/");
  redirect("/admin/jaunumi");
}

export async function updateArticle(
  id: number,
  _prevState: { error?: string } | undefined,
  formData: FormData,
) {
  await requireAdminSession();

  const parsed = parseArticleInput(formData);
  if ("error" in parsed) return parsed;

  const [existing] = await db.select().from(articles).where(eq(articles.id, id));
  if (!existing) return { error: "Raksts nav atrasts." };

  // The slug is locked at creation and never re-derived from an edited
  // title — otherwise renaming an article would break its published URL.
  const { title, excerpt, date, category, teamId, authorCoachId, body } = parsed;
  const articleFields = { title, excerpt, date, category, teamId, authorCoachId, body };

  const image = formData.get("image");
  let imageUrl = existing.image;
  if (image instanceof File && image.size > 0) {
    try {
      imageUrl = await saveUploadedPhoto(image, "articles");
    } catch (error) {
      return { error: (error as Error).message };
    }
    await deleteUploadedPhoto(existing.image);
  }

  const removeHighlights = formData.get("removeHighlights") === "on";
  const highlightFiles = parseHighlightFiles(formData);
  let highlights = existing.highlights;
  if (removeHighlights || highlightFiles.length > 0) {
    if (existing.highlights) {
      for (const url of existing.highlights.split("\n").filter(Boolean)) {
        await deleteUploadedPhoto(url);
      }
    }
    highlights = null;
  }
  if (highlightFiles.length > 0) {
    const highlightUrls: string[] = [];
    try {
      for (const file of highlightFiles) {
        highlightUrls.push(await saveUploadedPhoto(file, "articles"));
      }
    } catch (error) {
      return { error: (error as Error).message };
    }
    highlights = highlightUrls.join("\n");
  }

  await saveArticle({...articleFields,image:imageUrl,highlights},{id});

  revalidatePath("/admin/jaunumi");
  revalidatePath("/jaunumi");
  revalidatePath("/");
  revalidatePath("/jaunumi/[slug]", "page");
  redirect("/admin/jaunumi");
}

export async function deleteArticle(id: number) {
  await requireAdminSession();

  const [existing] = await db.select().from(articles).where(eq(articles.id, id));
  if (existing) {
    await deleteUploadedPhoto(existing.image);
    if (existing.highlights) {
      for (const url of existing.highlights.split("\n").filter(Boolean)) {
        await deleteUploadedPhoto(url);
      }
    }
  }

  await db.delete(records).where(eq(records.id, id));
  revalidatePath("/admin/jaunumi");
  revalidatePath("/jaunumi");
  revalidatePath("/");
}
