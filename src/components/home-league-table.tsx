"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { LeagueStandings } from "@/lib/league-standings-server";
import type { CalendarEvent } from "@/lib/calendar";
import { MonthCalendar } from "@/components/month-calendar";
import { StandingsTable } from "@/components/standings-table";

const scheduleCard = "min-w-0 rounded-3xl bg-club-navy-light/55 bg-linear-to-br px-3 py-5 text-white sm:px-6 sm:py-6 lg:self-stretch";

export function HomeLeagueTable({ leagues, events, today, minMonth, maxMonth, upcoming }: {
  leagues: LeagueStandings[];
  events: CalendarEvent[];
  today: string;
  minMonth: string;
  maxMonth: string;
  upcoming: ReactNode;
}) {
  const [selected, setSelected] = useState(0);
  const league = leagues[selected] ?? leagues[0];
  return (
    <section aria-labelledby="home-table-heading" className="bg-club-navy px-6 pb-12 sm:px-10 sm:pb-16 lg:px-14">
      <div className="mx-auto grid max-w-[1280px] gap-y-6 text-white sm:gap-y-8 lg:grid-cols-2 lg:items-start lg:gap-x-10 lg:pt-16 2xl:max-w-[1600px]">
        <div className="grid min-w-0 lg:auto-rows-fr gap-6 lg:col-span-2 lg:row-start-1 lg:grid-cols-2 lg:gap-10">{upcoming}</div>
        <div aria-hidden="true" className="mx-3 my-3 h-px bg-linear-to-r from-transparent via-white/25 to-transparent sm:mx-6 sm:my-4 lg:col-span-2 lg:row-start-2" />
        <div className={`${scheduleCard} from-club-red/10 via-transparent lg:col-start-2 lg:row-start-3`}>
          <div className="mb-4 flex min-h-10 items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <h2 id="home-table-heading" aria-live="polite" aria-atomic="true" className="min-w-0 pl-2 text-2xl leading-tight font-semibold break-words uppercase sm:pl-3 sm:text-3xl">{league?.label ?? "Turnīra tabula"}</h2>
            </div>
            {leagues.length > 1 && <div className="flex shrink-0 items-center gap-2">
              <button type="button" aria-label="Iepriekšējā līga" onClick={() => setSelected((current) => (current - 1 + leagues.length) % leagues.length)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" aria-label="Nākamā līga" onClick={() => setSelected((current) => (current + 1) % leagues.length)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
            </div>}
          </div>
          <div className="overflow-hidden rounded-2xl [&_thead_tr]:border-0 [&_thead_tr]:text-white/75 [&_thead_th]:py-4 [&_tbody_tr]:border-white/10 [&_td:last-child]:font-semibold [&_td:last-child]:text-white [&_tbody_tr:last-child]:border-b-0 [&_.text-club-red]:text-rose-300 [&_p]:text-white/65">
            <StandingsTable rows={league?.standings ?? []} label={league?.label ?? "Turnīra tabula"} compact expandedDesktop />
          </div>
        </div>
        <aside aria-label="Kalendārs" className={`${scheduleCard} from-sky-400/10 via-transparent lg:col-start-1 lg:row-start-3`}>
          <MonthCalendar events={events} leagues={leagues} today={today} minMonth={minMonth} maxMonth={maxMonth} compact theme="home" />
        </aside>
      </div>
    </section>
  );
}
