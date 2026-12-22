export type ArticleCategory =
  | "Klubs"
  | "Komandas"
  | "Spēles"
  | "Treniņi"
  | "Pasākumi";

export type Article = {
  id: number;
  slug: string;
  /** The article's page, /jaunumi/<slug>-<id>. */
  path: string;
  title: string;
  hasTitle: boolean;
  excerpt: string;
  date: string;
  category: ArticleCategory;
  team?: string;
  image: string;
  authorName?: string;
  authorPosition?: string;
  authorAvatar?: string;
  body: string[];
  highlights?: string[];
};

/** Formats a "YYYY-MM-DD" date into the Latvian display style used
 *  throughout the jaunumi pages, e.g. "5. sept. 2026". */
export function formatArticleDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
  const monthLabel = new Intl.DateTimeFormat("lv-LV", {
    timeZone: "Europe/Riga",
    month: "short",
  }).format(noonUtc);
  return `${day}. ${monthLabel} ${year}`;
}

/** A short label for links and sharing. Never written back into the article. */
export function articleLabel(article: { title: string; excerpt: string; category: string; date: string }) {
  const title = article.title.trim();
  if (title) return title;
  const intro = article.excerpt.trim();
  if (!intro) return article.category + " · " + formatArticleDate(article.date);
  return intro.length <= 90 ? intro : intro.slice(0, 89).trimEnd() + "…";
}
