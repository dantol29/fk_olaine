import "server-only";
import { cache } from "react";
import { eq, ne } from "drizzle-orm";

import { news, type ArticleRow, articles } from "@/db/queries";
import { articleAddress, articleIdFromAddress, articlePath } from "@/lib/article-path";
import { articleLabel, formatArticleDate, type Article } from "@/lib/jaunumi";


type AuthorCoach =
  | { name: string; position: string; photoUrl: string | null }
  | null
  | undefined;

function rowToArticle(row: ArticleRow, teamName: string | null, authorCoach: AuthorCoach): Article {
  const highlights = row.highlights?.split("\n").filter(Boolean);
  return {
    id: row.id,
    slug: row.slug,
    path: articlePath(row),
    title: articleLabel(row),
    hasTitle: Boolean(row.title.trim()),
    excerpt: row.excerpt,
    date: formatArticleDate(row.date),
    category: row.category,
    team: teamName ?? undefined,
    image: row.image,
    authorName: authorCoach?.name ?? undefined,
    authorPosition: authorCoach?.position ?? undefined,
    authorAvatar: authorCoach?.photoUrl ?? undefined,
    body: row.body.split("\n").filter(Boolean),
    highlights: highlights && highlights.length > 0 ? highlights : undefined,
  };
}

/** All articles for the /jaunumi directory, newest first. */
export async function getArticles(): Promise<Article[]> {
  const rows = await news();
  return rows.map((row) => rowToArticle(row, row.team?.name ?? null, row.authorCoach));
}

/** The article at an address, and whether that is its current address. Cached per request so generateMetadata
 *  and the page body share one lookup. */
export const getArticleByAddress = cache(
  async (address: string): Promise<{ article: Article; isCurrentAddress: boolean } | null> => {
    const find = (where: ReturnType<typeof eq>) => news(where,1).then(rows=>rows[0]);
    const toResult = (row: NonNullable<Awaited<ReturnType<typeof find>>>) => ({
      article: rowToArticle(row, row.team?.name ?? null, row.authorCoach),
      isCurrentAddress: articleAddress(row) === address,
    });
    // The current address first: "<slug>-<id>" with the id of this very article.
    const id = articleIdFromAddress(address);
    const byId = id === null ? undefined : await find(eq(articles.id, id));
    if (byId && articleAddress(byId) === address) return toResult(byId);
    // An old address was the slug alone (which may itself end in a number, such as a year).
    const bySlug = await find(eq(articles.slug, address));
    if (bySlug) return toResult(bySlug);
    return byId ? toResult(byId) : null;
  },
);

/** Other recent articles shown on an article detail page. */
export async function getRelatedArticles(
  excludeSlug: string,
  limit = 4,
): Promise<{ slug: string; path: string; title: string; date: string; image: string }[]> {
  const rows = await news(ne(articles.slug, excludeSlug),limit);
  return rows.map((row) => ({
    slug: row.slug,
    path: articlePath(row),
    title: articleLabel(row),
    date: formatArticleDate(row.date),
    image: row.image,
  }));
}
