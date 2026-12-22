import { HomeScheduleEmpty } from "@/components/home-schedule-empty";
import Link from "next/link";
import { getLeagueLogosForDisplay } from "@/lib/league-standings-server";
import { getAllGamesFromDb } from "@/lib/games-server";
import { UpcomingMatches } from "@/components/upcoming-matches";

export async function HomeUpcomingGames() {
  const [games, leagues] = await Promise.all([getAllGamesFromDb(), getLeagueLogosForDisplay()]);
  const next = games.filter((game) => game.currentSeason && !game.isPast).sort((a, b) => a.rawDate.localeCompare(b.rawDate) || a.time.localeCompare(b.time))[0];
  const allGamesLink = <Link href="/speles" className="mx-auto mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline focus-visible:outline-white">Visas spēles <span aria-hidden="true">→</span></Link>;
  return <section className="relative z-10 grid min-w-0">
    {next ? <UpcomingMatches games={[next]} leagues={leagues} showFixtures={false}>{allGamesLink}</UpcomingMatches> : (
      <HomeScheduleEmpty headingId="empty-match-heading" message="Gaidāmo spēļu pašlaik nav">
        {allGamesLink}
      </HomeScheduleEmpty>
    )}
  </section>;
}
