import { desc, eq, count } from "drizzle-orm";
import { db } from "@/db/client";
import * as s from "@olaine/database/schema";
import { requireAdminSession } from "@/lib/auth";
import { SaveForm } from "@/components/admin/save-form";
import { AdminLink } from "@/components/admin/admin-link";
import { changeSeason } from "./actions";

function Competition({ seasonId, row }: { seasonId: number; row?: typeof s.championships.$inferSelect }) {
  return (
    <details className="border-t border-black/10">
      <summary>
        {row ? row.name : "+ Pievienot sacensības"}
        {row && !row.isCurrent && " · Arhīvs"}
      </summary>
      <SaveForm className="pb-4" action={changeSeason.bind(null, "competition", row?.id ?? 0)}>
        <input type="hidden" name="seasonId" value={seasonId} />
        <label className="block max-w-lg">
          Nosaukums
          <input name="name" required maxLength={100} defaultValue={row?.name} />
        </label>
        <div className="my-4 flex flex-wrap gap-5">
          <label>
            <input type="checkbox" name="current" defaultChecked={row?.isCurrent ?? true} />
            Aktīvas
          </label>
          <label>
            <input type="checkbox" name="friendly" defaultChecked={row?.isFriendly} />
            Draudzības spēles
          </label>
          <label>
            <input type="checkbox" name="scoreless" defaultChecked={row?.isScoreless} />
            Bez rezultāta uzskaites
          </label>
        </div>
      </SaveForm>
    </details>
  );
}
export default async function Seasons() {
  await requireAdminSession();
  const [sports, seasons, competitions, rows] = await Promise.all([
    db.select().from(s.sports).orderBy(s.sports.id),
    db.select().from(s.seasons).orderBy(desc(s.seasons.id)),
    db.select().from(s.championships).orderBy(s.championships.name),
    db
      .select({ id: s.teamRosters.seasonId, total: count() })
      .from(s.teamRosters)
      .where(eq(s.teamRosters.hasLeft, false))
      .groupBy(s.teamRosters.seasonId),
  ]);
  return (
    <div className="admin-sheet">
      <h1>Sezonas un sacensības</h1>
      <p className="mt-3 max-w-2xl text-black/65">
        Katrā sporta veidā viena sezona nosaka, kuru sastāvu rāda komandu lapās. Iepriekšējo sezonu dati
        saglabājas.
      </p>
      {sports.map((sport) => (
        <section key={sport.id}>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2>{sport.name}</h2>
            <AdminLink className="font-semibold underline underline-offset-4" href="/admin/teams">
              Komandas →
            </AdminLink>
          </div>
          {seasons
            .filter((season) => season.sportId === sport.id)
            .map((season) => {
              const current = sport.currentSeasonId === season.id;
              return (
                <div key={season.id} className="mb-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f5f5f5] p-4">
                    <div>
                      <span className="mr-3 text-xl font-bold tabular-nums">{season.name}</span>
                      <span className="text-black/60">
                        Vietas sastāvos: {rows.find((row) => row.id === season.id)?.total ?? 0}
                      </span>
                    </div>
                    {current ? (
                      <span className="border-l-4 border-club-red pl-2 font-semibold">Pašreizējā sezona</span>
                    ) : (
                      <SaveForm
                        action={changeSeason.bind(null, "activate", season.id)}
                        label="Aktivizēt"
                        confirmText={`Rādīt sezonas “${season.name}” sastāvus klubā?`}
                      />
                    )}
                  </div>
                  <div className="pl-4">
                    {competitions
                      .filter((row) => row.seasonId === season.id)
                      .map((row) => (
                        <Competition key={row.id} row={row} seasonId={season.id} />
                      ))}
                    <Competition seasonId={season.id} />
                  </div>
                </div>
              );
            })}
          <SaveForm
            className="flex flex-wrap items-end gap-4 border-t border-black/20 pt-4"
            label="Izveidot sezonu"
            action={changeSeason.bind(null, "season", sport.id)}
          >
            <label>
              Jauna sezona
              <input required name="name" placeholder="Piemēram, 2027" maxLength={60} />
            </label>
            <label className="py-3">
              <input type="checkbox" name="copy" defaultChecked />
              Kopēt pašreizējos sastāvus bez vārtiem
            </label>
          </SaveForm>
        </section>
      ))}
      <section>
        <details>
          <summary>+ Pievienot sporta veidu</summary>
          <SaveForm className="sheet-fields" action={changeSeason.bind(null, "sport", 0)} label="Pievienot">
            <label>
              Sporta veids
              <input required name="name" placeholder="Telpu futbols" maxLength={100} />
            </label>
            <label>
              Pirmā sezona
              <input name="first" required maxLength={60} />
            </label>
          </SaveForm>
        </details>
      </section>
    </div>
  );
}
