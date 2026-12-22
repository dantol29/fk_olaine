import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { TeamLogo } from "@/components/game-fixture-card";
import { getAllGamesFromDb } from "@/lib/games-server";
import { publicProtocol } from "@/db/public-protocol";
import { kinds, resultLabel } from "@/lib/match-result";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const match = cache(async (id: string) => {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  const [game] = await getAllGamesFromDb(Number(id));
  if (!game) notFound();
  return game;
});
export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const game = await match(id);
  return {
    title: game.home.name + " – " + game.away.name + " · " + game.rawDate,
    alternates: { canonical: "/speles/" + id },
  };
}
export default async function MatchPage({ params }: Props) {
  const game = await match((await params).id);
  const protocol = await publicProtocol(game.id);
  if (!protocol) notFound();
  const { events, lineup, officials, personnel } = protocol;
  const sides = ["home", "away"] as const;
  const score = game.isScoreless
    ? "–"
    : game.homeScore != null && game.awayScore != null
      ? game.homeScore + " : " + game.awayScore
      : game.isPast
        ? "–"
        : game.time;
  return (
    <>
      <SiteHeader />
      <main className="bg-white text-club-navy">
        <div className="bg-club-navy px-5 pt-6 pb-12 text-white sm:px-10 sm:pb-16">
          <div className="mx-auto max-w-5xl">
            <Link
              href={"/speles?team=" + encodeURIComponent(game.teamName)}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/80 hover:underline"
            >
              ← Visas spēles
            </Link>
            <header className="mt-5 text-center">
              <p className="text-sm font-semibold tracking-wider text-white/70 uppercase">
                {game.seasonName} · {game.teamName}
                {!game.teamName.endsWith(" · " + game.sportName) && " · " + game.sportName}
              </p>
              <h1 className="mt-2 text-xl font-bold uppercase sm:text-3xl">
                {game.league}
                {game.round && " · " + game.round}
              </h1>
              <div className="my-9 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-10">
                {sides.map((side) => (
                  <div
                    key={side}
                    className={
                      "flex min-w-0 flex-col items-center gap-4 " + (side === "away" ? "order-last" : "")
                    }
                  >
                    <TeamLogo
                      team={
                        side === game.ourSide && !game[side].logo
                          ? { ...game[side], logo: "/fk-olaine-crest-v2.png" }
                          : game[side]
                      }
                      className="!size-16 !rounded-none !bg-transparent object-contain !ring-0 sm:!size-24"
                    />
                    <h2 className="text-sm font-bold uppercase [overflow-wrap:anywhere] sm:text-2xl">
                      {game[side].name}
                    </h2>
                  </div>
                ))}
                <div className="text-3xl font-semibold whitespace-nowrap tabular-nums sm:text-7xl">
                  {score}
                </div>
              </div>
              {resultLabel(game) && (
                <p className="mx-auto mb-4 w-fit rounded-full bg-white/10 px-4 py-2 text-sm font-semibold">
                  {resultLabel(game)}
                </p>
              )}
              <p className="text-sm text-white/80 sm:text-base">
                {game.rawDate.split("-").reverse().join(".")} · {game.time} · {game.venue}
                {game.attendance !== null && " · Skatītāji " + game.attendance}
              </p>
            </header>
          </div>
        </div>
        <div className="mx-auto max-w-5xl space-y-12 px-5 py-12 sm:px-10">
          {events.length > 0 && (
            <section>
              <h2 className="mb-5 text-2xl font-bold uppercase">Spēles gaita</h2>
              <ol className="divide-y divide-black/10 border-y border-black/10">
                {events.map((e) => (
                  <li
                    key={e.id}
                    className="grid grid-cols-[4rem_1fr] gap-3 py-4 sm:grid-cols-[5rem_1fr_1fr] sm:items-center"
                  >
                    <span className="font-bold tabular-nums">
                      {e.minute == null
                        ? "—"
                        : String(e.minute) +
                          (e.added ? "+" + e.added : "") +
                          (e.second === null ? "′" : ":" + String(e.second).padStart(2, "0"))}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-black/55 uppercase">{game[e.side].name}</p>
                      <p className="mt-1 font-semibold">
                        {e.name}
                        {e.other && (e.kind === "substitution" ? " · Nomainīja " : " · Piespēle ") + e.other}
                      </p>
                    </div>
                    <span className="col-start-2 flex items-center gap-2 text-sm font-semibold sm:col-start-3 sm:justify-end">
                      {["red", "second_yellow", "yellow"].includes(e.kind) && (
                        <span
                          aria-hidden
                          className={
                            "h-4 w-3 rounded-sm " + (e.kind === "yellow" ? "bg-amber-400" : "bg-red-600")
                          }
                        />
                      )}
                      {kinds[e.kind]}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {(lineup.length > 0 || personnel.length > 0) && (
            <section>
              <h2 className="mb-5 text-2xl font-bold uppercase">Sastāvs</h2>
              <div className="grid gap-6 md:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">
                {sides.map((side) => {
                  const players = lineup.filter((p) => p.side === side),
                    staff = personnel.filter((p) => p.side === side);
                  if (!players.length && !staff.length) return null;
                  return (
                    <div key={side} className="overflow-hidden rounded-2xl border border-black/10">
                      <h3 className="bg-club-navy px-5 py-4 font-bold text-white uppercase">
                        {game[side].name}
                      </h3>
                      {([true, false, null] as const).map((starter) => {
                        const group = players.filter((p) => p.starter === starter);
                        return group.length ? (
                          <div key={String(starter)} className="px-5 py-3">
                            <h4 className="my-2 text-xs font-bold tracking-wider text-black/55 uppercase">
                              {starter === null ? "Spēlētāji" : starter ? "Pamatsastāvs" : "Rezervisti"}
                            </h4>
                            {group.map((p) => (
                              <p key={p.id} className="flex items-center gap-3 border-t border-black/10 py-3">
                                <span className="w-6 shrink-0 font-bold text-club-red">
                                  {p.number ?? "–"}
                                </span>
                                <span>{p.name}</span>
                                <span className="ml-auto text-xs font-semibold">
                                  {[p.captain && "Kapteinis", p.keeper && "Vārtsargs"]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </p>
                            ))}
                          </div>
                        ) : null;
                      })}
                      {staff.map((s) => (
                        <p className="border-t border-black/10 px-5 py-3" key={s.id}>
                          {s.name} · {s.role ?? "Personāls"}
                        </p>
                      ))}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          {officials.length > 0 && (
            <section>
              <h2 className="mb-4 text-2xl font-bold uppercase">Tiesneši</h2>
              {officials.map((r) => (
                <p className="border-t border-black/10 py-3" key={r.id}>
                  {r.name}
                  {r.role && " · " + r.role}
                </p>
              ))}
            </section>
          )}
          {!events.length && !lineup.length && !personnel.length && !officials.length && (
            <p className="text-center text-black/60">Spēles protokols vēl nav pieejams.</p>
          )}
          {game.fixturesUrl && (
            <a href={game.fixturesUrl} className="inline-block font-semibold underline underline-offset-4">
              Sacensību spēļu saraksts ↗
            </a>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
