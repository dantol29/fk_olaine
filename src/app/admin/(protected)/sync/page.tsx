import { and, eq, desc, ne } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { db } from "@/db/client";
import { games, leagueSources } from "@/db/queries";
import { requireAdminSession } from "@/lib/auth";
import { SaveForm } from "@/components/admin/save-form";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { decide, restore, runSource } from "./actions";
const date = (v: number) => new Date(v).toLocaleString("lv-LV", { timeZone: "Europe/Riga" });
function schedule(raw: string | null) {
  if (!raw) return "—";
  try {
    const item = JSON.parse(raw);
    if (item.date) return [item.date, item.startTime, item.location].join(" · ");
  } catch {}
  return raw;
}
export default async function Sync() {
  await requireAdminSession();
  const q = s.syncProposals;
  const proposals = () =>
    db
      .select({ p: q, home: games.homeTeam, away: games.awayTeam })
      .from(q)
      .leftJoin(games, eq(q.gameId, games.id))
      .orderBy(desc(q.lastSeenAt));
  const [sources, open, history, runs, requests, ignored, disabled] = await Promise.all([
    db.select().from(leagueSources),
    proposals().where(eq(q.status, "open")),
    proposals().where(ne(q.status, "open")).limit(30),
    db.select().from(s.syncRuns).orderBy(desc(s.syncRuns.id)).limit(20),
    db.select().from(s.syncRequests).orderBy(desc(s.syncRequests.id)).limit(30),
    db.select().from(s.syncIgnoredGames),
    db
      .select({ id: s.sources.id, url: s.sourceLinks.url })
      .from(s.sources)
      .innerJoin(s.sourceLinks, eq(s.sourceLinks.sourceId, s.sources.id))
      .where(and(eq(s.sources.type, "lff"), eq(s.sources.isEnabled, false), eq(s.sourceLinks.name, "url"))),
  ]);
  return (
    <div className="space-y-6 break-words">
      <h1 className="text-3xl font-bold">Sinhronizācija</h1>
      <section className="admin-sheet">
        <h2>Jāpārskata ({open.length})</h2>
        {!open.length && <p>Nav neizskatītu izmaiņu.</p>}
        {open.map(({ p, home, away }) => (
          <article className="space-y-2 border-t py-4" key={p.id}>
            <strong>
              {home} – {away}
            </strong>{" "}
            · {p.message}
            <p>Pašlaik · {schedule(p.beforeJson)}</p>
            <p>LFF · {schedule(p.afterJson)}</p>
            <div className="flex flex-wrap gap-3">
              {p.kind === "schedule" && p.afterJson && (
                <SaveForm action={decide.bind(null, p.id, true, p.afterJson)} label="Apstiprināt" />
              )}
              <SaveForm action={decide.bind(null, p.id, false, p.afterJson ?? "")} label="Noraidīt" />
            </div>
          </article>
        ))}
      </section>
      <section className="admin-sheet">
        <h2>LFF avoti</h2>
        <Link className="underline" href="/admin/league-sources">
          Pārvaldīt līgas
        </Link>
        {sources
          .filter((v) => v.url)
          .map((v) => (
            <div key={v.id} className="flex flex-wrap justify-between gap-3 border-t py-3">
              {v.label} · {v.seasonName} {v.isScheduled && v.activeSeason ? "· automātiski" : ""}
              {v.isScheduled && v.activeSeason ? (
                <SaveForm
                  action={runSource.bind(null, v.id)}
                  label="Sinhronizēt"
                  confirmText="Importēt jaunas spēles un atjaunināt rezultātus?"
                />
              ) : (
                <Link className="underline" href={"/admin/league-sources/" + v.id + "/import"}>
                  Pārskatīt importu
                </Link>
              )}
            </div>
          ))}
        {disabled.map((v) => (
          <div key={v.id} className="border-t py-3">
            {v.url}
            <SaveForm action={restore.bind(null, v.id, "source")} label="Ieslēgt bez grafika" />
          </div>
        ))}
      </section>
      <section className="admin-sheet">
        <h2>Izlaistās spēles ({ignored.length})</h2>
        {ignored.map((i) => (
          <div key={i.id} className="border-t py-3">
            {i.label}
            <SaveForm action={restore.bind(null, i.id, "game")} label="Atļaut atkārtotu importu" />
          </div>
        ))}
      </section>
      <section className="admin-sheet space-y-4">
        <h2>Vēsture</h2>
        <details>
          <summary>Pēdējie lēmumi</summary>
          {history.map(({ p, home, away }) => (
            <p className="border-t py-2" key={p.id}>
              {home} – {away} · {schedule(p.afterJson)} · {p.status}
            </p>
          ))}
        </details>
        <details>
          <summary>Sinhronizācijas reizes</summary>
          {runs.map((r) => (
            <p className="border-t py-2" key={r.id}>
              #{r.id} · {date(r.startedAt)} · {r.status} · Jaunas {r.addedCount} · Izmaiņas{" "}
              {r.autoChangedCount} · Priekšlikumi {r.proposalsCount} {r.errorText}
            </p>
          ))}
        </details>
        <details>
          <summary>Pieprasījumi</summary>
          {requests.map((r) => (
            <p className="border-t py-2" key={r.id}>
              #{r.runId} · {date(r.startedAt)} · {r.host}
              {r.path} · {r.outcome} · {r.durationMs} ms
            </p>
          ))}
        </details>
      </section>
    </div>
  );
}
