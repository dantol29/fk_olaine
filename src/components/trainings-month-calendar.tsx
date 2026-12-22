"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { TrainingSession } from "./training-session";
import type { TrainingListItem } from "@/lib/trainings-server";

const monthName = new Intl.DateTimeFormat("lv-LV", { month: "long", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("lv-LV", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const weekdays = ["Pr", "Ot", "Tr", "Ce", "Pk", "Se", "Sv"];

export function TrainingsMonthCalendar({ trainings }: { trainings: TrainingListItem[] }) {
  const [today] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" }).format(new Date()),
  );
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selection, setSelection] = useState<string | null>(null);
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const year = first.getUTCFullYear();
  const index = first.getUTCMonth();
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const dates = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) =>
    new Date(Date.UTC(year, index, i - offset + 1)).toISOString().slice(0, 10),
  );
  const marked = new Set(
    trainings
      .map((t) => t.rawDate)
      .filter((date) => date.startsWith(month))
      .sort(),
  );
  const active =
    selection && marked.has(selection)
      ? selection
      : ([...marked].find((date) => date >= today) ?? [...marked].at(-1));
  const selected = trainings
    .filter((t) => t.rawDate === active)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  function move(delta: number) {
    setMonth(new Date(Date.UTC(year, index + delta, 1)).toISOString().slice(0, 7));
    setSelection(null);
  }
  return (
    <div className="bg-linear-to-b from-sky-400/10 to-transparent px-4 pt-5 pb-10 sm:px-7">
      <div className="flex items-center justify-between gap-2">
        <h3 aria-live="polite" className="text-lg font-semibold uppercase sm:text-2xl">
          {monthName.format(first)}{" "}
          <span className="text-sm font-normal text-white/65 sm:text-base">{year}</span>
        </h3>
        <div className="flex shrink-0 gap-1.5">
          {[-1, 1].map((delta) => (
            <button
              type="button"
              key={delta}
              aria-label={delta < 0 ? "Iepriekšējais mēnesis" : "Nākamais mēnesis"}
              onClick={() => move(delta)}
              className="grid size-10 place-items-center rounded-xl bg-white/10 transition-colors hover:bg-white/20"
            >
              {delta < 0 ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6 grid grid-cols-7 pb-2 text-center text-xs font-semibold tracking-wider text-white/65 uppercase">
        {weekdays.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {dates.map((date) => {
          const current = date.startsWith(month);
          const has = marked.has(date);
          const picked = date === active;
          return (
            <div key={date} className="grid place-items-center border-t border-white/10 py-1">
              <button
                type="button"
                disabled={!has}
                aria-label={fullDate.format(new Date(date))}
                aria-pressed={has ? picked : undefined}
                aria-current={date === today ? "date" : undefined}
                onClick={() => setSelection(date)}
                className={cn(
                  "relative flex h-11 w-full max-w-11 items-center justify-center rounded-xl font-medium tabular-nums transition-colors",
                  current ? "text-white/65" : "text-white/25",
                  date === today && "ring-1 ring-sky-200/60 ring-inset",
                  has && "cursor-pointer bg-sky-300/10 pb-1 font-semibold text-white hover:bg-sky-300/25",
                  picked && "bg-club-red text-white hover:bg-club-red-dark",
                )}
              >
                {Number(date.slice(8))}
                {has && (
                  <span
                    className={cn(
                      "absolute bottom-1.5 size-1.5 rounded-full",
                      picked ? "bg-white" : "bg-sky-200",
                    )}
                  />
                )}
              </button>
            </div>
          );
        })}
      </div>
      <div aria-live="polite" className="mt-5 border-t border-white/15 pt-5">
        {active ? (
          <>
            <h3 className="font-semibold text-sky-200 first-letter:uppercase">
              {fullDate.format(new Date(active))}
            </h3>
            <ul className="divide-y divide-white/10">
              {selected.map((training) => (
                <TrainingSession key={training.id} training={training} compact />
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-white/70">Šomēnes treniņu nav.</p>
        )}
      </div>
    </div>
  );
}
