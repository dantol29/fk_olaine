import "server-only";
import { cache } from "react";
import { and, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { leagueSources, teams } from "@/db/queries";
import { backfillClubLogos } from "@/lib/club-logos";
import { getStandings, type StandingRow } from "@/lib/standings";

export type LeagueStandings = {
  id?: number;
  label: string;
  standings: StandingRow[];
  url: string;
  teamName?: string;
  teamId?: number;
  logoUrl?: string | null;
};

export const getLeagueLogosForDisplay = cache(async function getLeagueLogosForDisplay(): Promise<
  LeagueStandings[]
> {
  const sources = await db
    .select({
      id: leagueSources.id,
      label: leagueSources.label,
      teamName: teams.publicName,
      teamId: teams.id,
      logoUrl: leagueSources.logoUrl,
      url: leagueSources.url,
    })
    .from(leagueSources)
    .innerJoin(teams, eq(leagueSources.teamId, teams.id))
    .where(
      and(eq(teams.isActive, true), eq(leagueSources.activeSeason, 1), eq(leagueSources.isEnabled, true)),
    )
    .orderBy(leagueSources.displayOrder, leagueSources.label);
  return sources.map((source) => ({ ...source, url: source.url ?? "", standings: [] }));
});

/** Every league source the admin has given a standings URL, live-fetched.
 *  Shared by the homepage hero and the /speles page so both stay in sync
 *  with the same real data. A per-source fetch failure just shows that one
 *  league empty (LeagueSelector already renders "Tabula pašlaik nav
 *  pieejama." for an empty list), not the whole page falling back. */
export const getLeagueStandingsForDisplay = cache(async function getLeagueStandingsForDisplay(): Promise<
  LeagueStandings[]
> {
  try {
    const sources = await db
      .select({
        id: leagueSources.id,
        label: leagueSources.label,
        standingsUrl: leagueSources.standingsUrl,
        teamName: teams.publicName,
        teamId: teams.id,
        logoUrl: leagueSources.logoUrl,
      })
      .from(leagueSources)
      .innerJoin(teams, eq(leagueSources.teamId, teams.id))
      .where(
        and(eq(teams.isActive, true), eq(leagueSources.activeSeason, 1), eq(leagueSources.isEnabled, true)),
      )
      .orderBy(leagueSources.displayOrder, leagueSources.label);

    if (sources.length === 0) {
      return [];
    }

    const results = await Promise.all(
      sources.map(async (source) => {
        const url = source.standingsUrl ?? "";
        if (!url)
          return {
            id: source.id,
            label: source.label,
            standings: [],
            url,
            teamName: source.teamName,
            teamId: source.teamId,
            logoUrl: source.logoUrl,
          };
        try {
          const standings = await getStandings(url);
          return {
            id: source.id,
            label: source.label,
            standings,
            url,
            teamName: source.teamName,
            teamId: source.teamId,
            logoUrl: source.logoUrl,
          };
        } catch {
          return {
            id: source.id,
            label: source.label,
            standings: [],
            url,
            teamName: source.teamName,
            teamId: source.teamId,
            logoUrl: source.logoUrl,
          };
        }
      }),
    );

    // Best-effort: also catch any club logo LFF has on file for a team
    // that only ever shows up in a standings table (not a fixtures list),
    // same idempotent backfill the fixtures import uses. A failure here
    // must never take down the standings themselves.
    try {
      const scrapedLogos = new Map<string, string>();
      for (const { standings } of results) {
        for (const row of standings) {
          if (row.logo) scrapedLogos.set(row.team, row.logo);
        }
      }
      await backfillClubLogos(scrapedLogos);
    } catch {
      // Ignore — logos will simply stay unresolved until the next successful run.
    }

    return results;
  } catch {
    return [];
  }
});
