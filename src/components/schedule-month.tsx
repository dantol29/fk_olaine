import type { ReactNode } from "react";

const monthName = new Intl.DateTimeFormat("lv-LV", { month: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("lv-LV", { weekday: "short", timeZone: "UTC" });

export function ScheduleDate({ date }: { date: string }) {
  return (
    <time dateTime={date} className="flex w-11 flex-col items-center gap-1 sm:w-20">
      <span className="text-3xl leading-none font-semibold tabular-nums sm:text-5xl">{date.slice(8)}</span>
      <span className="text-xs font-medium tracking-wider text-sky-200 uppercase sm:text-sm">
        {weekday.format(new Date(date)).replace(/\.$/, "")}
      </span>
    </time>
  );
}

export function ScheduleMonth({ month, children }: { month: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-3xl bg-club-navy-light/55 bg-linear-to-br from-sky-400/10 via-transparent">
      <h3 className="mx-4 flex items-baseline gap-2 border-b border-white/20 py-5 text-xl font-semibold uppercase sm:mx-8 sm:py-6 sm:text-2xl">
        {monthName.format(new Date(month + "-01"))}
        <span className="text-base font-normal text-white/65">{month.slice(0, 4)}</span>
      </h3>
      <ul className="divide-y divide-white/10">{children}</ul>
    </div>
  );
}
