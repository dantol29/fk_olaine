import { eq, and } from "drizzle-orm";
import * as s from "@olaine/database/schema";
import { db } from "@/db/client";
import { teams } from "@/db/queries";
import { registerEntry, changeRegistration, EntryError } from "@/db/entries";
import { requireAdminSession } from "@/lib/auth";
import { SaveForm } from "@/components/admin/save-form";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AdminLink as Link } from "@/components/admin/admin-link";
async function save(
  mode: "entry" | "save" | "copy" | "remove" | "delete",
  id: number,
  _: unknown,
  data: FormData,
) {
  "use server";
  const user = await requireAdminSession();
  let target = id;
  try {
    if (mode === "entry") target = await registerEntry(user.id, id, data);
    else await changeRegistration(user.id, id, mode, data);
  } catch (e) {
    return {
      error:
        e instanceof EntryError
          ? e.message
          : "Pieteikumu nevar saglabāt. Pārbaudi nosaukumu un saistītās spēles vai avotus.",
    };
  }
  revalidatePath("/", "layout");
  if (!id || mode === "delete")
    redirect(mode === "delete" ? "/admin/entries" : "/admin/entries?id=" + target);
  return { message: "Saglabāts" };
}
export default async function Entries({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requireAdminSession();
  const [clubs, competitions, entries] = await Promise.all([
    db.select().from(teams).orderBy(teams.name),
    db
      .select({
        id: s.championships.id,
        name: s.championships.name,
        season: s.seasons.name,
        sport: s.sports.name,
      })
      .from(s.championships)
      .innerJoin(s.seasons, eq(s.seasons.id, s.championships.seasonId))
      .innerJoin(s.sports, eq(s.sports.id, s.seasons.sportId))
      .orderBy(s.championships.name),
    db.select().from(s.entries).orderBy(s.entries.name),
  ]);
  const selected = Number((await searchParams).id);
  const active = entries.find((e) => e.id === selected) ?? entries[0];
  const id = active?.id ?? 0;
  const [members, eligible] = await Promise.all([
    db
      .select({ record: s.entryRosters, name: s.players.name })
      .from(s.entryRosters)
      .innerJoin(s.players, eq(s.players.id, s.entryRosters.playerId))
      .where(eq(s.entryRosters.entryId, id))
      .orderBy(s.players.name),
    db
      .selectDistinct({ id: s.players.id, name: s.players.name, dob: s.players.birthdate })
      .from(s.players)
      .innerJoin(s.teamRosters, eq(s.teamRosters.playerId, s.players.id))
      .innerJoin(s.entryTeams, eq(s.entryTeams.teamId, s.teamRosters.teamId))
      .innerJoin(s.entries, eq(s.entries.id, s.entryTeams.entryId))
      .innerJoin(
        s.championships,
        and(
          eq(s.championships.id, s.entries.championshipId),
          eq(s.championships.seasonId, s.teamRosters.seasonId),
        ),
      )
      .where(and(eq(s.entries.id, id), eq(s.teamRosters.hasLeft, false)))
      .orderBy(s.players.name),
  ]);
  function competition(key: number) {
    const c = competitions.find((row) => row.id === key);
    return [c?.sport, c?.season, c?.name].join(" · ");
  }
  function fields(n?: number | null, p?: string | null) {
    return (
      <>
        <label>
          Numurs
          <input type="number" min={0} max={999} name="number" defaultValue={n ?? ""} />
        </label>
        <label>
          Pozīcija
          <input name="position" defaultValue={p ?? ""} />
        </label>
      </>
    );
  }
  return (
    <div className="admin-sheet">
      <h1 className="text-2xl font-bold">Sacensību pieteikumi</h1>
      <p className="mt-2">Pieteikuma sastāvs attiecas tikai uz izvēlētajām sacensībām.</p>
      <section>
        <details open={!active}>
          <summary>Jauns pieteikums</summary>
          {competitions.length && clubs.length ? (
            <SaveForm action={save.bind(null, "entry", 0)} label="Izveidot">
              <div className="sheet-fields">
                <label>
                  Sacensības
                  <select name="championship">
                    {competitions.map((c) => (
                      <option value={c.id} key={c.id}>
                        {competition(c.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Komanda
                  <select name="team">
                    {clubs.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.sportName} · {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Nosaukums sacensībās
                  <input name="name" required />
                </label>
              </div>
            </SaveForm>
          ) : (
            <Link href="/admin/seasons">Vispirms izveido komandu un sacensības →</Link>
          )}
        </details>
        {active && (
          <form className="sheet-fields">
            <label>
              Pieteikums
              <select name="id" key={id} defaultValue={id}>
                {entries.map((e) => (
                  <option key={e.id} value={e.id}>
                    {competition(e.championshipId)} · {e.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="bg-black p-2 text-white">Atvērt</button>
          </form>
        )}
      </section>
      {active && (
        <section key={id}>
          <p>{competition(active.championshipId)}</p>
          <h2>
            {active.name} · {members.length}
          </h2>
          <details>
            <summary>Rediģēt pieteikumu</summary>
            <SaveForm action={save.bind(null, "entry", id)}>
              <div className="sheet-fields">
                <label>
                  Nosaukums
                  <input name="name" required defaultValue={active.name} />
                </label>
              </div>
            </SaveForm>
            <SaveForm
              className="mt-3"
              action={save.bind(null, "delete", id)}
              label="Dzēst tukšu pieteikumu"
              confirmText="Dzēst pieteikumu?"
            />
          </details>
          <SaveForm
            className="my-4"
            action={save.bind(null, "copy", id)}
            label="Pievienot trūkstošos no sezonas sastāva"
          />
          <SaveForm action={save.bind(null, "save", id)} label="Pievienot">
            <div className="sheet-fields">
              <label>
                Spēlētājs
                <select name="player" required defaultValue="">
                  <option value="" disabled>
                    Izvēlies
                  </option>
                  {eligible
                    .filter((p) => !members.some((m) => m.record.playerId === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.dob}
                      </option>
                    ))}
                </select>
              </label>
              {fields()}
            </div>
          </SaveForm>
          {members.map(({ record: r, name }) => (
            <details key={r.id}>
              <summary>
                {r.number ?? "—"} · {name} · {r.position}
              </summary>
              <SaveForm action={save.bind(null, "save", id)}>
                <input type="hidden" name="player" value={r.playerId} />
                <div className="sheet-fields">{fields(r.number, r.position)}</div>
              </SaveForm>
              <SaveForm
                className="mt-3"
                action={save.bind(null, "remove", id)}
                label="Noņemt"
                confirmText="Noņemt no šī pieteikuma?"
              >
                <input type="hidden" name="player" value={r.playerId} />
              </SaveForm>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
