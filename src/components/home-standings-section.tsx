import Link from "next/link";
import { HomeScheduleEmpty } from "@/components/home-schedule-empty";
import { HomeLeagueTable } from "@/components/home-league-table";
import { getLeagueStandingsForDisplay } from "@/lib/league-standings-server";
import { getScheduleForRange, toDateKey } from "@/lib/calendar";
import type { ReactNode } from "react";

export async function HomeStandingsSection({ upcoming }: { upcoming: ReactNode }) {
  const today = toDateKey(new Date());
  const year = Number(today.slice(0, 4));
  const [allLeagues, events] = await Promise.all([
    getLeagueStandingsForDisplay(),
    getScheduleForRange(new Date(Date.UTC(year - 1, 0, 1)), new Date(Date.UTC(year + 1, 11, 31, 12))),
  ]);
  const leagues = allLeagues.filter(
    (league) => league.id !== undefined && league.url.trim().length > 0,
  );
  const preview = [];
  const seen = new Set<string>();
  for (const event of events) {
    if (event.eventType !== "other" || !event.href || seen.has(event.href) || toDateKey(event.end) < today) continue;
    seen.add(event.href);
    preview.push({ ...event, href: event.href });
    if (preview.length === 3) break;
  }

  const allEventsLink = <Link href="/notikumi" className="mx-auto mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline focus-visible:outline-white">Visi notikumi <span aria-hidden="true">→</span></Link>;

  return <HomeLeagueTable leagues={leagues} events={events} today={today} minMonth={`${year - 1}-01`} maxMonth={`${year + 1}-12`} upcoming={<>
    {upcoming}
    {preview.length ? <section aria-labelledby="home-events-heading" className="home-events-card relative isolate flex min-w-0 flex-col justify-center overflow-hidden rounded-3xl bg-club-navy px-5 py-6 text-white shadow-[0_-6px_24px_rgba(11,22,38,0.16)] sm:px-8 sm:shadow-none">
      <div aria-hidden="true" className="home-match-background -z-10" />
        <h2 id="home-events-heading" className="text-xl font-semibold uppercase sm:text-2xl">Notikumi</h2>
        <ul className="mt-3 divide-y divide-white/15">
          {preview.map((event) => <li key={event.uid}>
            <Link href={event.href} className="group grid items-baseline gap-x-4 gap-y-1 py-3 focus-visible:outline-white xl:grid-cols-[1fr_auto]">
              <h3 className="min-w-0 text-lg leading-tight font-semibold group-hover:underline">{event.title}</h3>
              <p className="text-sm font-semibold tabular-nums xl:text-right">{event.span ?? [event.dateLabel, event.timeLabel].filter(Boolean).join(" · ")}</p>
              {event.location && <p className="text-sm text-white/75 xl:col-span-2">{event.location}</p>}
            </Link>
          </li>)}
        </ul>
      {allEventsLink}
    </section> : <HomeScheduleEmpty className="home-events-card" headingId="home-events-heading" message="Gaidāmo notikumu pašlaik nav">
      {allEventsLink}
    </HomeScheduleEmpty>}
  </>} />;
}
