import { MapPin } from "lucide-react";
import { ScheduleDate } from "./schedule-month";
import { CoachAvatars } from "./training-fixture-card";
import type { TrainingListItem } from "@/lib/trainings-server";

export function TrainingSession({
  training,
  compact = false,
}: {
  training: TrainingListItem;
  compact?: boolean;
}) {
  return (
    <li
      className={
        compact
          ? "py-5"
          : "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8 lg:gap-8"
      }
    >
      {!compact && <ScheduleDate date={training.rawDate} />}
      <div
        className={
          compact
            ? "flex flex-col gap-4 [overflow-wrap:anywhere]"
            : "flex min-w-0 flex-col gap-4 border-l border-white/20 pl-3 [overflow-wrap:anywhere] sm:pl-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:pl-8"
        }
      >
        <div className="min-w-0">
          <p className="text-xl leading-tight font-semibold tabular-nums sm:text-2xl lg:text-3xl">
            {training.startTime}–{training.endTime}
          </p>
          <p className="mt-2 flex items-start gap-2 text-sm leading-snug text-white/75 sm:text-base">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sky-200" />
            {training.location.replace(/[,\s]+$/, "")}
          </p>
        </div>
        {training.coaches.length > 0 && (
          <div
            className={compact ? "flex items-center gap-3" : "flex items-center gap-3 lg:w-1/3 lg:shrink-0"}
          >
            <CoachAvatars
              coaches={training.coaches.slice(0, 3)}
              avatarClassName="size-8 text-xs ring-club-navy-light"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-sky-200">
                {training.coaches.length === 1 ? "Treneris" : "Treneri"}
              </p>
              <p className="text-sm leading-snug sm:text-base">
                {training.coaches.map((c) => c.name).join(", ")}
              </p>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
