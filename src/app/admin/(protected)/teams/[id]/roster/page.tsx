import { and, desc, eq } from "drizzle-orm";
import Image from "next/image";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import * as s from "@olaine/database/schema";
import { requireAdminSession } from "@/lib/auth";
import { AdminLink } from "@/components/admin/admin-link";
import { SaveForm } from "@/components/admin/save-form";
import { rosterChange } from "./actions";

const positions: Record<string, string> = {
  goalkeeper: "Vārtsargs",
  defender: "Aizsargs",
  midfielder: "Pussargs",
  forward: "Uzbrucējs",
};
export default async function TeamRoster({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  await requireAdminSession();
  const teamId = Number((await params).id);
  if (!Number.isSafeInteger(teamId)) notFound();
  const [item] = await db
    .select()
    .from(s.teams)
    .innerJoin(s.sports, eq(s.teams.sportId, s.sports.id))
    .where(eq(s.teams.id, teamId));
  if (!item) notFound();
  const { teams: team, sports: sport } = item;
  const seasons = await db
    .select()
    .from(s.seasons)
    .where(eq(s.seasons.sportId, sport.id))
    .orderBy(desc(s.seasons.id));
  const seasonId = Number((await searchParams).season ?? sport.currentSeasonId);
  if (!seasons.some((row) => row.id === seasonId)) notFound();
  const [members, all] = await Promise.all([
    db
      .select({ membership: s.teamRosters, player: s.players, picture: s.photos.url })
      .from(s.teamRosters)
      .innerJoin(s.players, eq(s.players.id, s.teamRosters.playerId))
      .leftJoin(s.photos, eq(s.photos.id, s.teamRosters.photoId))
      .where(and(eq(s.teamRosters.teamId, teamId), eq(s.teamRosters.seasonId, seasonId)))
      .orderBy(s.teamRosters.hasLeft, s.players.name),
    db
      .select({ id: s.players.id, name: s.players.name, birthdate: s.players.birthdate })
      .from(s.players)
      .orderBy(s.players.name),
  ]);
  const available = all.filter((p) => !members.some((m) => m.player.id === p.id));
  return (
    <div className="admin-sheet">
      <AdminLink className="font-semibold underline underline-offset-4" href="/admin/teams">
        ← Komandas
      </AdminLink>
      <h1 className="mt-4">{team.name} · Sastāvs</h1>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <strong className="mr-3">{sport.name}</strong>
        {seasons.map((row) => (
          <AdminLink
            key={row.id}
            href={`/admin/teams/${teamId}/roster?season=${row.id}`}
            aria-current={row.id === seasonId ? "page" : undefined}
            className={`px-4 py-3 font-semibold ${row.id === seasonId ? "bg-club-navy text-white" : "bg-white hover:underline"}`}
          >
            {row.name}
            {row.id === sport.currentSeasonId ? " · Pašreizējā" : ""}
          </AdminLink>
        ))}
      </div>
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Spēlētāji ({members.filter((m) => !m.membership.hasLeft).length})</h2>
          <AdminLink href="/admin/players/new" className="font-semibold underline underline-offset-4">
            Jauns spēlētājs →
          </AdminLink>
        </div>
        {available.length > 0 && (
          <SaveForm
            key={seasonId}
            action={rosterChange.bind(null, teamId, seasonId, 0)}
            className="my-5 flex flex-wrap items-end gap-3"
            label="Pievienot sastāvam"
          >
            <label className="max-w-md flex-1">
              Kluba spēlētājs
              <select name="player" required defaultValue="">
                <option disabled value="">
                  Izvēlies spēlētāju
                </option>
                {available.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.birthdate} · #{p.id}
                  </option>
                ))}
              </select>
            </label>
          </SaveForm>
        )}
        <p className="my-4 text-black/60">
          Izvēlies spēlētāju, lai mainītu numuru, pozīciju vai foto tikai šīs sezonas sastāvā. Tukši lauki
          izmanto profila datus.
        </p>
        {members.map(({ membership: m, player: p, picture }) => (
          <details key={m.id} className="border-t border-black/15">
            <summary>
              <span className="ml-1 inline-block w-10 tabular-nums">{m.number ?? p.number ?? "–"}</span>
              {p.name}{" "}
              <span className="ml-2 font-normal text-black/60">
                {p.birthdate} · {positions[m.position ?? p.position ?? ""] ?? "Bez pozīcijas"}
              </span>
              {m.hasLeft && <span className="ml-3 text-club-red">Atstāja komandu</span>}
            </summary>
            <SaveForm className="pb-5" action={rosterChange.bind(null, teamId, seasonId, p.id)}>
              <div className="sheet-fields">
                <label>
                  Numurs
                  <input
                    type="number"
                    min={0}
                    max={999}
                    name="number"
                    defaultValue={m.number ?? ""}
                    placeholder={String(p.number ?? "No profila")}
                  />
                </label>
                <label>
                  Pozīcija
                  <select name="position" defaultValue={m.position ?? ""}>
                    <option value="">No profila</option>
                    {Object.entries(positions).map(([v, n]) => (
                      <option value={v} key={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Komandas foto
                  <input type="file" name="photo" accept="image/png,image/jpeg,image/webp" />
                </label>
              </div>
              {picture && (
                <div className="my-3 flex items-center gap-3">
                  <Image width={56} height={56} src={picture} alt={p.name} />
                  <label>
                    <input type="checkbox" name="removePhoto" />
                    Noņemt komandas foto
                  </label>
                </div>
              )}
              <label className="mb-4 block">
                <input type="checkbox" name="left" defaultChecked={m.hasLeft} />
                Atstāja komandu šajā sezonā
              </label>
            </SaveForm>
          </details>
        ))}
      </section>
    </div>
  );
}
