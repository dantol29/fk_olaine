import "server-only";

import { like, or } from "drizzle-orm";

import { listArticles, roster, articles } from "@/db/queries";
import { articleLabel } from "@/lib/jaunumi";
import { articlePath } from "@/lib/article-path";

const RESULT_LIMIT = 5;

export type SearchResults = {
  articles: { slug: string; path: string; title: string; excerpt: string; image: string }[];
  players: { id: number; name: string; photoUrl: string | null; teamName: string | null }[];
  coaches: {
    id: number;
    name: string;
    position: string;
    photoUrl: string | null;
  }[];
  teams: { id: number; name: string }[];
};

const EMPTY_RESULTS: SearchResults = { articles: [], players: [], coaches: [], teams: [] };

/** Simple case-insensitive substring search across the site's public
 *  content — players, coaches, teams, and news articles. Good enough for
 *  a club site's content volume; no need for a real search index. */
export async function searchSite(query: string): Promise<SearchResults> {
  const q = query.trim();
  if (q.length < 2) return EMPTY_RESULTS;

  const pattern = `%${q}%`;

  const [articleRows, club] = await Promise.all([
    listArticles().where(or(like(articles.title, pattern), like(articles.excerpt, pattern))).limit(RESULT_LIMIT),
    roster(),
  ]);
  const matches = (item: {name:string}) => item.name.toLocaleLowerCase("lv").includes(q.toLocaleLowerCase("lv"));
  const playerRows = club.players.filter(matches).slice(0,RESULT_LIMIT);
  const coachRows = club.coaches.filter(matches).slice(0,RESULT_LIMIT);
  const teamRows = club.teams.filter(matches).slice(0,RESULT_LIMIT);
  return {
    articles: articleRows.map((article) => ({
      slug: article.slug,
      path: articlePath(article),
      title: articleLabel(article),
      excerpt: article.excerpt,
      image: article.image,
    })),
    players: playerRows.map((player) => ({
      id: player.id,
      name: player.name,
      photoUrl: player.photoUrl,
      teamName: player.playerTeams[0]?.team?.name ?? null,
    })),
    coaches: coachRows.map((coach) => ({
      id: coach.id,
      name: coach.name,
      position: coach.position,
      photoUrl: coach.photoUrl,
    })),
    teams: teamRows.map((team) => ({ id: team.id, name: team.name })),
  };
}
