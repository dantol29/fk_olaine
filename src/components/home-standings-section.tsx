import { ArrowRight, Clock3, MapPin } from "lucide-react";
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

  const allEventsLink = (
    <Link href="/notikumi" className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline focus-visible:outline-white">
      Visi notikumi <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform group-hover:translate-x-1" />
    </Link>
  );

  const month = new Intl.DateTimeFormat("lv-LV", { month: "short", timeZone: "Europe/Riga" });
  const eventsCard = preview.length ? (
    <section aria-labelledby="home-events-heading" className="home-events-card relative isolate flex min-w-0 flex-col overflow-hidden rounded-3xl bg-club-navy px-5 py-5 text-white shadow-[0_-6px_24px_rgba(11,22,38,0.16)] sm:px-8 sm:py-6 sm:shadow-none">
      <div aria-hidden="true" className="home-match-background -z-10" />
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="home-events-heading" className="text-xl font-semibold uppercase sm:text-2xl">Notikumi</h2>
        {allEventsLink}
      </div>
      <ul className="flex flex-1 flex-col divide-y divide-white/15">
        {preview.map((event) => {
          const date = toDateKey(event.start);
          const time = event.span ?? event.timeLabel;
          const venue = event.location?.replace(/[,\s]+$/, "");
          return (
            <li key={event.uid} className="flex flex-1">
              <Link href={event.href} className="group grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 py-4 focus-visible:outline-white sm:gap-5">
                <time dateTime={date} className="flex w-12 flex-col items-center gap-1 sm:w-16">
                  <span className="text-3xl leading-none font-semibold tabular-nums sm:text-4xl">{date.slice(8)}</span>
                  <span className="text-center text-[11px] leading-tight font-medium text-sky-200 uppercase sm:text-xs">
                    {month.format(event.start).replace(/\.$/, "")} <span className="text-white/70">{date.slice(0, 4)}</span>
                  </span>
                </time>
                <div className="border-l border-white/20 pl-3 [overflow-wrap:anywhere] sm:pl-5">
                  <h3 className="text-base leading-tight font-semibold underline-offset-4 group-hover:underline sm:text-lg">{event.title}</h3>
                  <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1 text-sm leading-snug text-white/75">
                    {time && <span className="flex items-start gap-1.5 font-medium text-white tabular-nums"><Clock3 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-sky-200" />{time}</span>}
                    {venue && <span className="flex items-start gap-1.5"><MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-sky-200" />{venue}</span>}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ) : (
    <HomeScheduleEmpty className="home-events-card" headingId="home-events-heading" message="Gaidāmo notikumu pašlaik nav">
      <div className="mx-auto mt-3">{allEventsLink}</div>
    </HomeScheduleEmpty>
  );

  return (
    <HomeLeagueTable
      leagues={leagues}
      events={events}
      today={today}
      minMonth={`${year - 1}-01`}
      maxMonth={`${year + 1}-12`}
      upcoming={<>{upcoming}{eventsCard}</>}
    />
  );
}
