import { getLeagueStandingsForDisplay } from "@/lib/league-standings-server";
import { ArrowRight } from "lucide-react";
import { JoinClubDrawer } from "@/components/join-club-drawer";
import { getSiteSettings } from "@/lib/site-settings";
import { HomeSlideshow } from "@/components/home-slideshow";
import { getHomeSlides } from "@/lib/home-slides";
import { connection } from "next/server";
import { LeagueSelector } from "@/components/league-selector";
import { SiteHeader } from "@/components/site-header";

const SHOW_LEAGUE_TABLE = false;

export async function Hero() {
  await connection();
  const [slides, settings] = await Promise.all([getHomeSlides(), getSiteSettings()]);
  const joinClass = "rounded-full! inline-flex min-h-12 items-center gap-3 bg-club-red px-5 text-sm font-semibold text-white uppercase hover:bg-club-red-dark focus-visible:outline-white";
  const joinLabel = <>{settings.headerJoinName} <ArrowRight className="size-4" aria-hidden="true" /></>;
  const leagues = SHOW_LEAGUE_TABLE ? await getLeagueStandingsForDisplay() : [];

  return (
    <section aria-label="FK Olaine attēli" className="relative bg-club-navy">
      <div className="home-hero-stage relative">
        <SiteHeader overlay />
        <div className="home-hero-frame home-page-hero-frame flex min-w-0 flex-col">
          <HomeSlideshow slides={slides} />
          <div className="absolute bottom-12 left-6 z-10 sm:hidden">
            {settings.headerJoinUrl === "#pievienojies" ? (
              <JoinClubDrawer triggerClassName={joinClass}>{joinLabel}</JoinClubDrawer>
            ) : (
              <a href={settings.headerJoinUrl} className={joinClass} target={/^https?:\/\//i.test(settings.headerJoinUrl) ? "_blank" : undefined} rel="noopener noreferrer">{joinLabel}</a>
            )}
          </div>
        </div>
      </div>
      {SHOW_LEAGUE_TABLE && (
        <aside aria-label="Turnīra tabula" className="home-hero-table mx-auto w-full max-w-[900px] px-5 py-8 sm:px-8">
          <LeagueSelector leagues={leagues} hero />
        </aside>
      )}
    </section>
  );
}
