import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { Metadata } from "next";

import { EventsDirectory, type EventListItem } from "@/components/events-directory";
import { JoinTeamCta } from "@/components/join-team-cta";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { toDateKey } from "@/lib/calendar";
import { getPublicEvents } from "@/lib/events-server";

export const metadata: Metadata = {
  title: "Notikumi",
  description: "FK Olaine notikumi — turnīri, nometnes un kluba pasākumi.",
  alternates: { canonical: "/notikumi" },
};

// "Upcoming" and "past" move with the date, so the page is rebuilt at least hourly.
export const revalidate = 3600;

export default async function EventsPage() {
  const today = toDateKey(new Date());
  const events: EventListItem[] = (await getPublicEvents()).map((event) => ({
    id: event.id,
    title: event.title,
    date: event.date,
    endDate: event.endDate,
    startTime: event.startTime,
    endTime: event.endTime,
    location: event.location,
    teams: event.teams.map((team) => team.name),
    path: event.path,
  }));
  // An event is upcoming until its last day is over. The list arrives latest first.
  const upcoming = events.filter((event) => (event.endDate ?? event.date) >= today).reverse();
  const past = events.filter((event) => (event.endDate ?? event.date) < today);

  return (
    <>
      <SiteHeader />
      <main className="public-club bg-club-navy px-6 text-white sm:px-10 lg:px-14">
        <div className="mx-auto max-w-[1920px] pt-8 pb-16 sm:pt-12 sm:pb-24">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h1 className="text-4xl leading-tight font-semibold tracking-tight uppercase sm:text-6xl lg:text-7xl">
              Notikumi
            </h1>
            <Link
              href="/kalendars"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline sm:text-base"
            >
              <CalendarDays aria-hidden="true" className="size-5 text-sky-200" />
              Kalendārs
            </Link>
          </div>
          <EventsDirectory upcoming={upcoming} past={past} />
        </div>
      </main>
      <JoinTeamCta />
      <SiteFooter />
    </>
  );
}
