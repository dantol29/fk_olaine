"use client";

import { ScheduleMonth, ScheduleDate } from "./schedule-month";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Clock3, MapPin, UsersRound } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatEventSpan } from "@/lib/events";

export type EventListItem = {
  id: number;
  title: string;
  date: string;
  endDate: string | null;
  startTime: string;
  endTime: string;
  location: string;
  teams: string[];
  path: string;
};

/** Past events shown at first, and added by each "Rādīt vairāk". */
const PAST_PAGE_SIZE = 12;

function EventRow({ event }: { event: EventListItem }) {
  const venue = event.location.replace(/[,\s]+$/, "");
  const time = event.endDate
    ? formatEventSpan(event.date, event.startTime, event.endDate, event.endTime)
    : event.startTime + "–" + event.endTime;

  return (
    <li>
      <Link
        href={event.path}
        className="group grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-6 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-6 sm:px-8 sm:py-8 lg:gap-8"
      >
        <ScheduleDate date={event.date} />
        <div className="border-l border-white/20 pl-3 [overflow-wrap:anywhere] sm:pl-6 lg:pl-8">
          <h4 className="text-lg leading-tight font-semibold text-pretty sm:text-2xl lg:text-3xl">
            {event.title}
          </h4>
          <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-2 text-sm leading-snug text-white/75 sm:text-base">
            <span className="flex items-start gap-2 font-medium text-white tabular-nums">
              <Clock3 className="mt-0.5 size-4 shrink-0 text-sky-200" aria-hidden="true" />
              {time}
            </span>
            {venue && (
              <span className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-sky-200" aria-hidden="true" />
                {venue}
              </span>
            )}
            {event.teams.length > 0 && (
              <span className="flex items-start gap-2">
                <UsersRound className="mt-0.5 size-4 shrink-0 text-sky-200" aria-hidden="true" />
                {event.teams.join(", ")}
              </span>
            )}
          </div>
        </div>
        <ArrowRight
          aria-hidden="true"
          className="hidden size-6 text-white/60 group-hover:text-white motion-safe:transition-transform motion-safe:group-hover:translate-x-1 sm:block"
        />
      </Link>
    </li>
  );
}

function EventMonths({ events }: { events: EventListItem[] }) {
  const months = new Map<string, EventListItem[]>();
  for (const event of events) {
    const key = event.date.slice(0, 7);
    const group = months.get(key);
    if (group) group.push(event);
    else months.set(key, [event]);
  }
  return (
    <div className="mt-5 space-y-8 sm:mt-7">
      {Array.from(months, ([key, rows]) => (
        <ScheduleMonth key={key} month={key}>
          {rows.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </ScheduleMonth>
      ))}
    </div>
  );
}

export function EventsDirectory({ upcoming, past }: { upcoming: EventListItem[]; past: EventListItem[] }) {
  const [showPast, setShowPast] = useState(false);
  const [shownPast, setShownPast] = useState(PAST_PAGE_SIZE);
  const visible = showPast ? past.slice(0, shownPast) : upcoming;

  return (
    <>
      <nav aria-label="Notikumi" className="flex min-w-0 gap-6 overflow-x-auto sm:gap-8">
        {["Gaidāmie", "Aizvadītie"].map((label, index) => {
          const active = showPast === (index === 1);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              aria-controls="event-list"
              onClick={() => setShowPast(index === 1)}
              className={cn(
                "relative shrink-0 pt-3 pb-2 text-base uppercase sm:text-lg",
                active &&
                  "font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-white",
              )}
            >
              {label}
            </button>
          );
        })}
      </nav>
      <section id="event-list">
        <h2 className="sr-only">{showPast ? "Aizvadītie" : "Gaidāmie"} notikumi</h2>
        {visible.length > 0 ? (
          <EventMonths events={visible} />
        ) : (
          <p className="mt-6 text-white/70" role="status">
            {showPast ? "Aizvadīto notikumu vēl nav." : "Pašlaik nav ieplānotu notikumu."}
          </p>
        )}
        {showPast && past.length > shownPast && (
          <button
            type="button"
            onClick={() => setShownPast((count) => count + PAST_PAGE_SIZE)}
            className="motion-action mt-8 inline-flex min-h-11 items-center rounded-xl border border-white/30 px-5 text-sm font-semibold text-white hover:bg-white/10"
          >
            Rādīt vairāk
          </button>
        )}
      </section>
    </>
  );
}
