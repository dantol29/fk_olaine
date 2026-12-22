import {resolveVenue} from "./directories";
import { and, ne, eq } from "drizzle-orm";
import { db, type Transaction } from "./client";
import * as s from "@olaine/database/schema";
import { parseClubPageMedia } from "@/lib/club-page-media";

export async function photo(tx: Transaction, url: string, width?: number, height?: number) {
  const [row] = await tx
    .insert(s.photos)
    .values({ url, width, height, createdAt: Date.now() })
    .onConflictDoUpdate({ target: s.photos.url, set: { url, width, height } })
    .returning({ id: s.photos.id });
  return row.id;
}
export async function venue(tx: Transaction, name: string) {
 const known=await resolveVenue(tx,name);if(known)return known;
  const [row] = await tx
    .insert(s.venues)
    .values({ name, createdAt: Date.now() })
    .onConflictDoUpdate({ target: s.venues.name, set: { name } })
    .returning({ id: s.venues.id });
  return row.id;
}
function images(value: string | null) {
  return value?.split("\n").filter(Boolean) ?? [];
}
type EventInput = Omit<typeof s.events.$inferInsert, "venueId" | "createdAt"> & {
  location: string;
  image: string | null;
  gallery: string | null;
};
export async function saveEvent(
  tx: Transaction,
  { location, image, gallery, ...fields }: EventInput,
  id?: number,
) {
  const createdAt = Date.now();
  const values = {
    ...fields,
    venueId: await venue(tx, location),
    photoId: image ? await photo(tx, image) : null,
  };
  const [event] =
    id === undefined
      ? await tx
          .insert(s.events)
          .values({ ...values, createdAt })
          .returning()
      : await tx
          .update(s.events)
          .set(values)
          .where(and(eq(s.events.id, id), ne(s.events.title, "Treniņš")))
          .returning();
  await tx.delete(s.eventPhotos).where(eq(s.eventPhotos.eventId, event.id));
  for (const [position, url] of images(gallery).entries()) {
    await tx
      .insert(s.eventPhotos)
      .values({ eventId: event.id, position, photoId: await photo(tx, url), createdAt });
  }
  return event;
}
type ArticleInput = Omit<typeof s.articles.$inferInsert, "photoId" | "createdAt" | "slug"> & {
  image: string;
  highlights: string | null;
  teamId: number | null;
  authorCoachId: number | null;
};
export function saveArticle(
  { image, highlights, teamId, authorCoachId, ...fields }: ArticleInput,
  target: { slug: string } | { id: number },
) {
  return db.transaction(async (tx) => {
    const createdAt = Date.now();
    const values = { ...fields, photoId: await photo(tx, image), authorStaffId: authorCoachId };
    const [article] =
      "slug" in target
        ? await tx
            .insert(s.articles)
            .values({ ...values, slug: target.slug, createdAt })
            .returning()
        : await tx.update(s.articles).set(values).where(eq(s.articles.id, target.id)).returning();
    const articleId = article.id;
    await tx.delete(s.articleTeams).where(eq(s.articleTeams.articleId, articleId));
    if (teamId) await tx.insert(s.articleTeams).values({ articleId, teamId });
    await tx.delete(s.articlePhotos).where(eq(s.articlePhotos.articleId, articleId));
    for (const [position, url] of images(highlights).entries()) {
      await tx
        .insert(s.articlePhotos)
        .values({ articleId, position, photoId: await photo(tx, url), createdAt });
    }
  });
}
type PartnerInput = Omit<typeof s.partners.$inferInsert, "photoId" | "createdAt"> & {
  logoUrl: string;
  logoWidth: number;
  logoHeight: number;
};
export function savePartner({ logoUrl, logoWidth, logoHeight, ...fields }: PartnerInput, id?: number) {
  return db.transaction(async (tx) => {
    const values = { ...fields, photoId: await photo(tx, logoUrl, logoWidth, logoHeight) };
    if (id === undefined) await tx.insert(s.partners).values({ ...values, createdAt: Date.now() });
    else await tx.update(s.partners).set(values).where(eq(s.partners.id, id));
  });
}
type PageInput = Omit<typeof s.clubPages.$inferInsert, "createdAt"> & { images: string | null };
export function savePage({ images, ...fields }: PageInput, id?: number) {
  return db.transaction(async (tx) => {
    const createdAt = Date.now();
    const { layout, actions, photos } = parseClubPageMedia(images);
    const [page] =
      id === undefined
        ? await tx
            .insert(s.clubPages)
            .values({ ...fields, layout, createdAt })
            .returning()
        : await tx
            .update(s.clubPages)
            .set({ ...fields, layout })
            .where(eq(s.clubPages.id, id))
            .returning();
    const clubPageId = page.id;
    await tx.delete(s.clubPageActions).where(eq(s.clubPageActions.clubPageId, clubPageId));
    await tx.delete(s.clubPagePhotos).where(eq(s.clubPagePhotos.clubPageId, clubPageId));
    for (const [position, action] of actions.entries())
      await tx.insert(s.clubPageActions).values({ ...action, clubPageId, position, createdAt });
    for (const [position, { src, alt, caption }] of photos.entries())
      await tx
        .insert(s.clubPagePhotos)
        .values({ clubPageId, position, alt, caption, photoId: await photo(tx, src), createdAt });
  });
}
