import type { MetadataRoute } from "next";
import { and, inArray, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { teams, games, articles, clubPages, events } from "@/db/queries";
import { articlePath } from "@/lib/article-path";
import { eventPath } from "@/lib/events";
import { getSiteUrl } from "@/lib/site-url";
import { parseClubPageMedia } from "@/lib/club-page-media";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/komandas`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${siteUrl}/speles`, changeFrequency: "daily", priority: 0.7 },
    { url: `${siteUrl}/notikumi`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${siteUrl}/treninji`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${siteUrl}/jaunumi`, changeFrequency: "daily", priority: 0.8 },
    { url: `${siteUrl}/kontakti`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteUrl}/kalendars`, changeFrequency: "daily", priority: 0.6 },
  ];

  const [rows, pageRows, matchRows, eventRows] = await Promise.all([
    db.select({ id: articles.id, slug: articles.slug, createdAt: articles.createdAt }).from(articles),
    db
      .select({ slug: clubPages.slug, updatedAt: clubPages.updatedAt, images: clubPages.images })
      .from(clubPages)
      .where(eq(clubPages.isPublished, true)),
    db
      .selectDistinct({ id: games.id })
      .from(games)
      .innerJoin(teams, eq(games.teamId, teams.id))
      .where(and(eq(teams.isActive, true), inArray(games.status, ["normal", "technical"]))),
    db.select({ id: events.id, title: events.title, image: events.image }).from(events),
  ]);
  const articleRoutes: MetadataRoute.Sitemap = rows.map((row) => ({
    url: `${siteUrl}${articlePath(row)}`,
    lastModified: new Date(row.createdAt),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const clubPageRoutes: MetadataRoute.Sitemap = pageRows.map((row) => ({
    url: `${siteUrl}/klubs/${row.slug}`,
    lastModified: new Date(row.updatedAt),
    changeFrequency: "monthly",
    priority: 0.5,
    images: parseClubPageMedia(row.images).photos.map((photo) => new URL(photo.src, siteUrl).href),
  }));

  const eventRoutes: MetadataRoute.Sitemap = eventRows.map((row) => ({
    url: `${siteUrl}${eventPath(row.id, row.title)}`,
    changeFrequency: "monthly",
    priority: 0.5,
    ...(row.image ? { images: [new URL(row.image, siteUrl).href] } : {}),
  }));

  return [
    ...staticRoutes,
    ...articleRoutes,
    ...clubPageRoutes,
    ...eventRoutes,
    ...matchRows.map(({ id }) => ({ url: `${siteUrl}/speles/${id}` })),
  ];
}
