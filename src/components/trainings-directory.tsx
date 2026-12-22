"use client";

import { ScheduleMonth } from "./schedule-month";
import { TrainingSession } from "./training-session";
import { CalendarDays, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { cn } from "@/lib/utils";
import type { TrainingListItem } from "@/lib/trainings-server";
import { CoachAvatars } from "@/components/training-fixture-card";
import { CalendarEventTeams } from "@/components/calendar-event-teams";
import { TrainingsMonthCalendar } from "@/components/trainings-month-calendar";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";

export function TrainingRow({ training, modal = false }: { training: TrainingListItem; modal?: boolean }) {
  return (
    <article className={cn("text-club-navy", !modal && "rounded-2xl border border-club-navy/15 p-4")}>
      <div className="flex items-center justify-between gap-3 border-b border-club-navy/10 pb-4">
        <p className="flex items-baseline gap-2">
          <span className="text-3xl leading-none font-semibold tabular-nums">{Number(training.day)}</span>
          <span className="text-xs font-medium uppercase text-club-navy/55">
            {training.month.toLowerCase()}
          </span>
        </p>
        <p className="text-xl font-semibold tabular-nums sm:text-2xl">
          {training.startTime}–{training.endTime}
        </p>
      </div>
      <div className="py-4">
        <CalendarEventTeams
          team={training.teamName}
          teamNames={training.teamNames}
          location={training.location}
        />
      </div>
      {training.coaches.length > 0 && (
        <div className="flex items-center gap-3 border-t border-club-navy/10 pt-4">
          <CoachAvatars coaches={training.coaches} avatarClassName="size-8 text-xs" />
          <div className="min-w-0">
            <p className="text-xs text-club-navy/50">Treneri</p>
            <p className="mt-0.5 text-sm font-medium leading-snug">
              {training.coaches.map((coach) => coach.name).join(", ")}
            </p>
          </div>
        </div>
      )}
    </article>
  );
}

export function TrainingsDirectory({
  trainings,
  birthdays,
  teams,
}: {
  trainings: TrainingListItem[];
  birthdays?: ReactNode;
  teams: { id: number; name: string }[];
}) {
  const teamNames = teams.map((team) => team.name);
  const [activeTeam, setActiveTeam] = useState(teamNames[0] ?? "");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const teamFiltered = trainings.filter((training) =>
    training.teamIds.includes(teams.find((t) => t.name === activeTeam)?.id ?? -1),
  );
  const visible = teamFiltered
    .filter((training) => !training.isPast)
    .sort((a, b) => `${a.rawDate}${a.startTime}`.localeCompare(`${b.rawDate}${b.startTime}`));
  const groups = new Map<string, TrainingListItem[]>();
  for (const training of visible) {
    const month = training.rawDate.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), training]);
  }

  return (
    <Drawer swipeDirection="right" open={calendarOpen} onOpenChange={setCalendarOpen}>
      <section className="trainings-page-hero bg-club-navy px-6 pt-8 text-white sm:px-10 sm:pt-12 lg:px-14">
        <div className="mx-auto max-w-[1920px]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h1 className="text-4xl leading-tight font-semibold tracking-tight uppercase sm:text-6xl lg:text-7xl">
              Treniņi
            </h1>
            <DrawerTrigger className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline sm:text-base">
              <CalendarDays className="size-5 text-sky-200" aria-hidden="true" />
              Kalendārs
            </DrawerTrigger>
          </div>
          <nav aria-label="Komandas" className="flex min-w-0 gap-6 overflow-x-auto sm:gap-8">
            {teamNames.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={activeTeam === name}
                onClick={() => {
                  setActiveTeam(name);
                }}
                className={cn(
                  "relative shrink-0 pt-3 pb-2 text-base uppercase sm:text-lg",
                  activeTeam === name &&
                    "font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-white",
                )}
              >
                {name}
              </button>
            ))}
          </nav>
        </div>
      </section>
      <section className="public-trainings bg-club-navy px-6 pt-5 pb-16 text-white sm:px-10 sm:pt-7 lg:px-14">
        <div className="mx-auto max-w-[1920px]">
          {visible.length ? (
            <div className="space-y-8">
              <h2 className="sr-only">Gaidāmie treniņi</h2>
              {[...groups].map(([month, sessions]) => (
                <ScheduleMonth key={month} month={month}>
                  {sessions.map((training) => (
                    <TrainingSession key={training.id} training={training} />
                  ))}
                </ScheduleMonth>
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-white/10 bg-club-navy-light px-6 py-16 text-center">
              <CalendarDays className="mx-auto mb-5 size-10 text-white/40" aria-hidden="true" />
              <h2 className="text-xl font-semibold">Gaidāmo treniņu pašlaik nav</h2>
              <p className="mt-3 text-sm text-white/60">
                {teamNames.length === 0
                  ? "Treniņu grafiks tiks papildināts."
                  : "Izvēlies citu komandu vai apskati iepriekšējos treniņus kalendārā."}
              </p>
            </div>
          )}
          {birthdays && (
            <div className="mx-auto mt-16 max-w-[1280px] border-t border-white/15 pt-10">{birthdays}</div>
          )}
        </div>
      </section>
      <DrawerContent
        className="!h-dvh !max-h-dvh !w-[min(100vw,520px)] border-none bg-club-navy text-white shadow-xl [--drawer-bleed-background:var(--club-navy)] data-[swipe-direction=right]:rounded-none motion-reduce:transition-none"
        overlayClassName="bg-black/50 supports-backdrop-filter:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between shrink-0 border-b border-white/10 px-5 py-5 sm:px-7">
          <div>
            <DrawerTitle className="text-xl font-semibold text-white sm:text-2xl">
              Treniņu kalendārs
            </DrawerTitle>
            <p className="mt-1 text-sm font-medium text-sky-200">{activeTeam}</p>
          </div>
          <DrawerClose
            aria-label="Aizvērt kalendāru"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="size-6" />
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TrainingsMonthCalendar key={activeTeam} trainings={teamFiltered} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
