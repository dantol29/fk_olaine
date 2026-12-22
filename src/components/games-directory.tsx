"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { CalendarDays, X } from "lucide-react";
import { useState, useEffect } from "react";

import { leagueForGame } from "@/lib/game-league";
import { cn } from "@/lib/utils";
import type { GameListItem } from "@/lib/games-server";
import type { LeagueStandings } from "@/lib/league-standings-server";
import { UpcomingMatches, MatchListCard, matchKickoff } from "@/components/upcoming-matches";
import { GamesMonthCalendar } from "@/components/games-month-calendar";
import { StandingsTable } from "@/components/standings-table";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";

type View = "fixtures" | "results" | "table";
const VIEWS: { id: View; label: string }[] = [
  { id: "fixtures", label: "Gaidāmās" },
  { id: "results", label: "Aizvadītās" },
  { id: "table", label: "Tabula" },
];

export function GamesDirectory({
  games,
  leagues,
  teams,
}: {
  games: GameListItem[];
  leagues: LeagueStandings[];
  teams: { id: number; name: string }[];
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const searchParams = useSearchParams();
  const [selectedTeam, setActiveTeam] = useState(() => searchParams.get("team") ?? "");
  const [view, setView] = useState<View>("fixtures");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarDate, setCalendarDate] = useState<string | null>(null);
  const [season, setSeason] = useState("current");
  const [leagueLabel, setLeagueLabel] = useState("");
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const teamNames = teams.map((team) => team.name);
  const activeTeam = teamNames.includes(selectedTeam) ? selectedTeam : (teamNames[0] ?? "");
  const teamId = teams.find((t) => t.name === activeTeam)?.id;
  const fixtures = games.filter((g) => g.teamId === teamId);
  const pastSeasons = new Map(
    fixtures.filter((g) => !g.currentSeason).map((g) => [String(g.seasonId), g.seasonName]),
  );
  const teamGames = fixtures.filter((g) =>
    view === "results" && season !== "current" ? String(g.seasonId) === season : g.currentSeason,
  );

  const upcoming = teamGames.filter((game) => !game.isPast && matchKickoff(game) > now);
  const displayedGames =
    view === "results"
      ? teamGames.filter((game) => game.isPast || matchKickoff(game) <= now).reverse()
      : upcoming;
  const teamLeagues = leagues.filter((league) => league.teamId === teamId);
  const league = teamLeagues.find((item) => String(item.id) === leagueLabel) ?? teamLeagues[0];
  const leagueLogo = league?.logoUrl && league.logoUrl !== failedLogo ? league.logoUrl : null;

  return (
    <Drawer swipeDirection="right" open={calendarOpen} onOpenChange={setCalendarOpen}>
      <section className="games-page-hero bg-black px-6 pt-6 text-white sm:px-10 sm:pt-8 lg:px-14">
        <div className="mx-auto max-w-[1920px]">
          <h1 className="mb-2 text-5xl leading-tight font-semibold uppercase sm:text-6xl lg:text-7xl">
            Spēles
          </h1>
          <div className="flex flex-col justify-between lg:flex-row lg:items-end lg:gap-3">
            <nav
              aria-label="Komandas"
              className="flex min-w-0 items-end gap-6 overflow-x-auto sm:gap-8 lg:min-h-12"
            >
              {teamNames
                .map((name) => ({ name, value: name }))
                .map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={activeTeam === item.value}
                    onClick={() => {
                      setActiveTeam(item.value);
                      setSeason("current");
                      setLeagueLabel("");
                      setCalendarDate(null);
                    }}
                    className={cn(
                      "relative shrink-0 pt-3 pb-2 text-base uppercase sm:text-lg",
                      activeTeam === item.value &&
                        "font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-white",
                    )}
                  >
                    {item.name}
                  </button>
                ))}
            </nav>
            <div className="flex shrink-0 items-center justify-end py-2 lg:pb-1">
              <DrawerTrigger className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white/10 px-5 text-xs font-semibold text-white uppercase hover:bg-white/20">
                <CalendarDays className="size-5" aria-hidden="true" />
                Skatīt kalendārā
              </DrawerTrigger>
            </div>
          </div>
        </div>
      </section>

      <section className="public-games bg-club-navy px-6 pt-10 pb-16 text-white sm:px-10 sm:pt-12 lg:px-14">
        <div className="mx-auto max-w-[1920px]">
          <div
            role="tablist"
            aria-label="Spēļu skats"
            className="mx-auto mb-6 flex w-fit max-w-full border-b border-black/10"
          >
            {VIEWS.map((item) => (
              <button
                key={item.id}
                id={`games-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={view === item.id}
                aria-controls={`games-panel-${item.id}`}
                onClick={() => setView(item.id)}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const index = VIEWS.findIndex((tab) => tab.id === item.id);
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? VIEWS.length - 1
                        : (index + (event.key === "ArrowRight" ? 1 : -1) + VIEWS.length) % VIEWS.length;
                  setView(VIEWS[next].id);
                  document.getElementById(`games-tab-${VIEWS[next].id}`)?.focus();
                }}
                tabIndex={view === item.id ? 0 : -1}
                className={cn(
                  "border-b-4 px-4 pt-3 pb-1 text-sm font-semibold uppercase sm:px-8 sm:text-lg",
                  view === item.id ? "border-black text-black" : "border-transparent text-black/40",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {view === "results" && pastSeasons.size > 0 && (
            <div className="mb-6 flex justify-center">
              <label className="flex items-center gap-3 text-sm font-semibold">
                Sezona
                <select
                  className="border border-black/20 bg-white px-4 py-2 text-black"
                  value={season}
                  onChange={(e) => {
                    setSeason(e.target.value);
                    setCalendarDate(null);
                  }}
                >
                  <option value="current">
                    {fixtures.find((g) => g.currentSeason)?.seasonName ?? "Aktuālā sezona"}
                  </option>
                  {[...pastSeasons].reverse().map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div id={`games-panel-${view}`} role="tabpanel" aria-labelledby={`games-tab-${view}`}>
            {view === "table" ? (
              <>
                <div className="mb-8 flex flex-col items-center gap-4">
                  {teamLeagues.length > 1 && (
                    <select
                      aria-label="Līga"
                      value={league?.id ?? ""}
                      onChange={(event) => setLeagueLabel(event.target.value)}
                      className="max-w-full border-b border-black/20 bg-transparent px-3 py-2 text-center text-base font-semibold"
                    >
                      {teamLeagues.map((item) => (
                        <option key={item.id ?? item.label} value={item.id}>
                          {item.label}
                          {!activeTeam && item.teamName ? ` — ${item.teamName}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  <Image
                    src={leagueLogo ?? "/fk-olaine-crest-v2.png"}
                    alt={leagueLogo ? (league?.label ?? "Līgas logo") : "FK Olaine"}
                    width={120}
                    height={120}
                    className="size-30 object-contain"
                    onError={() => {
                      if (leagueLogo) setFailedLogo(leagueLogo);
                    }}
                  />
                </div>
                <div className="overflow-hidden rounded-3xl border border-white/15 bg-transparent text-white [&_thead_tr]:border-0 [&_thead_tr]:bg-club-navy-light [&_thead_th]:py-4 [&_tbody_tr]:border-white/10 [&_tbody_tr:last-child]:border-b-0 [&_.text-club-red]:text-rose-300 [&_p]:text-white/65">
                  <StandingsTable rows={league?.standings ?? []} label={league?.label ?? "Turnīra tabula"} />
                </div>
              </>
            ) : displayedGames.length > 0 ? (
              <UpcomingMatches games={displayedGames} leagues={teamLeagues} completed={view === "results"} />
            ) : (
              <div className="border border-black/10 px-6 py-16 text-center">
                <h2 className="text-xl font-semibold">
                  {view === "fixtures" ? "Gaidāmo spēļu nav" : "Aizvadīto spēļu nav"}
                </h2>
                <p className="mt-3 text-black/55">Izvēlies citu komandu.</p>
              </div>
            )}
          </div>
        </div>
      </section>
      <DrawerContent
        className="!h-dvh !max-h-dvh !w-[min(100vw,520px)] border-none bg-white shadow-xl data-[swipe-direction=right]:rounded-none motion-reduce:transition-none"
        overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between bg-black px-6 py-4 text-white">
          <div>
            <DrawerTitle className="text-2xl text-white">Spēļu kalendārs</DrawerTitle>
            <p className="mt-1 text-sm text-white/60">{activeTeam || "Visas komandas"}</p>
          </div>
          <DrawerClose aria-label="Aizvērt kalendāru" className="flex size-11 items-center justify-center">
            <X className="size-6" />
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <GamesMonthCalendar
            games={teamGames}
            activeDateKey={calendarDate}
            onSelectDate={setCalendarDate}
            className="!ml-0 !w-full !rounded-none !bg-black"
          />
          <div className="p-6">
            {calendarDate ? (
              <div className="space-y-5">
                {teamGames
                  .filter((game) => game.rawDate === calendarDate)
                  .map((game) => (
                    <MatchListCard
                      key={game.id}
                      game={game}
                      league={leagueForGame(game, teamLeagues)}
                      completed={game.isPast || matchKickoff(game) <= now}
                      drawer
                      showInfo={false}
                    />
                  ))}
              </div>
            ) : (
              <p className="text-sm text-black/60">
                Izvēlies atzīmēto datumu, lai skatītu spēles informāciju.
              </p>
            )}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
