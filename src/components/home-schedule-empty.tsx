import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function HomeScheduleEmpty({ headingId, message, children, className }: {
  headingId: string;
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={headingId} className={cn("relative isolate flex min-h-[264px] min-w-0 flex-col items-center justify-center overflow-hidden rounded-3xl bg-club-navy px-5 py-6 text-center text-white shadow-[0_-6px_24px_rgba(11,22,38,0.16)] sm:min-h-[324px] sm:px-8 sm:shadow-none", className)}>
      <div aria-hidden="true" className="home-match-background -z-10" />
      <Image src="/fk-olaine-crest-v2.png" alt="" width={80} height={80} className="size-16 object-contain sm:size-20" />
      <h2 id={headingId} className="mt-6 text-xl font-semibold uppercase sm:text-2xl">{message}</h2>
      {children}
    </section>
  );
}
