import { refreshOpponent } from "../../../sync/actions";
import { readReport } from "@/lib/opponent-report";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { AdminLink } from "@/components/admin/admin-link";
import { SaveForm } from "@/components/admin/save-form";
import { db } from "@/db/client";
import { games } from "@/db/queries";
import * as s from "@olaine/database/schema";
import { requireAdminSession } from "@/lib/auth";
import { saveProtocol } from "./actions";
import type { ProtocolPart } from "@/db/protocol";

import { kinds } from "@/lib/match-result";
const statuses = {
  normal: "Parasta",
  technical: "Tehniskais rezultāts",
  cancelled: "Atcelta",
  postponed: "Pārcelta",
};
function NumberField({
  name,
  title,
  value,
  max = 999,
}: {
  name: string;
  title: string;
  value?: number | null;
  max?: number;
}) {
  return (
    <label>
      {title}
      <input type="number" min={0} max={max} name={name} defaultValue={value ?? ""} />
    </label>
  );
}
export default async function GameSheet({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminSession();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) notFound();
  const links = await db
    .select({ id: s.gameSources.id })
    .from(s.gameSources)
    .innerJoin(s.sources, eq(s.gameSources.sourceId, s.sources.id))
    .where(and(eq(s.gameSources.gameId, id), eq(s.sources.type, "lff"), eq(s.sources.isEnabled, true)));
  const [players, staff, lineup, events, officials, refs, imports] = await Promise.all([
    db
      .select({ id: s.players.id, name: s.players.name, birthdate: s.players.birthdate })
      .from(s.players)
      .orderBy(s.players.name),
    db.select({ id: s.staff.id, name: s.staff.name }).from(s.staff).orderBy(s.staff.name),
    db.select().from(s.gameLineups).where(eq(s.gameLineups.gameId, id)).orderBy(s.gameLineups.number),
    db
      .select()
      .from(s.gameEvents)
      .where(eq(s.gameEvents.gameId, id))
      .orderBy(
        s.gameEvents.minute,
        s.gameEvents.addedMinutes,
        s.gameEvents.second,
        s.gameEvents.sequence,
        s.gameEvents.id,
      ),
    db.select().from(s.gameStaff).where(eq(s.gameStaff.gameId, id)),
    db.select().from(s.gameReferees).where(eq(s.gameReferees.gameId, id)),
    db
      .select({ protocol: s.opponentProtocols })
      .from(s.opponentProtocols)
      .innerJoin(s.gameSources, eq(s.gameSources.id, s.opponentProtocols.gameSourceId))
      .where(eq(s.gameSources.gameId, id)),
  ]);
  const action = (part: ProtocolPart, row = 0) => saveProtocol.bind(null, id, part, row);
  const name = (key: number | null) => players.find((p) => p.id === key)?.name;
  const sides = { home: game.homeTeam, away: game.awayTeam };
  const entryId = game.homeEntryId ?? game.awayEntryId!;
  const registrations = await db.select().from(s.entryRosters).where(eq(s.entryRosters.entryId, entryId));
  const registered = new Map(registrations.map((r) => [r.playerId, r]));
  const options = players
    .slice()
    .sort((a, b) => Number(registered.has(b.id)) - Number(registered.has(a.id)))
    .map((p) => (
      <option key={p.id} value={p.id}>
        {registered.has(p.id) ? "✓ " : ""}
        {p.name} · {p.birthdate} · #{p.id}
      </option>
    ));
  function record(part: ProtocolPart, key: number, description: string) {
    return (
      <li key={key} className="flex items-center justify-between gap-3 border-b border-black/10 py-2">
        <span>{description}</span>
        <SaveForm
          action={action(part, key)}
          label="Noņemt"
          confirmText={`Noņemt ierakstu “${description}”?`}
        />
      </li>
    );
  }
  return (
    <div className="admin-sheet">
      <div className="flex flex-wrap justify-between gap-4 font-semibold underline underline-offset-4">
        <AdminLink href="/admin/games">← Spēles</AdminLink>
        <AdminLink href={`/admin/games/${id}`}>Rediģēt spēli</AdminLink>
      </div>
      <h1 className="mt-4">Spēles protokols</h1>
      <header className="mt-6 bg-club-navy px-4 py-6 text-center text-white">
        <p className="text-sm text-white/80">
          {game.league ?? "Draudzības spēle"} · {game.date} · {game.startTime}
        </p>
        <div className="my-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-base font-semibold sm:gap-8 sm:text-2xl">
          <span className="text-right">{game.homeTeam}</span>
          <strong className="text-3xl tabular-nums sm:text-5xl">
            {game.homeScore ?? "–"} : {game.awayScore ?? "–"}
          </strong>
          <span className="text-left">{game.awayTeam}</span>
        </div>
        <p className="text-white/80">
          {game.location} · {statuses[game.status]}
        </p>
      </header>
      <section>
        <h2>Rezultāts un spēles dati</h2>
        <SaveForm action={action("result")}>
          <div className="sheet-fields">
            <label>
              Statuss
              <select name="status" defaultValue={game.status}>
                {Object.entries(statuses).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kārta
              <input name="round" defaultValue={game.round ?? ""} maxLength={160} />
            </label>
            <NumberField title="Skatītāji" name="attendance" value={game.attendance} max={1000000} />
          </div>
          <div className="sheet-fields">
            <NumberField title="Mājinieku vārti" name="homeScore" value={game.homeScore} />
            <NumberField title="Viesu vārti" name="awayScore" value={game.awayScore} />
            <NumberField
              title="Mājinieku pēcspēles sitieni"
              name="homePenalties"
              value={game.homePenalties}
            />
            <NumberField title="Viesu pēcspēles sitieni" name="awayPenalties" value={game.awayPenalties} />
          </div>
          <label className="mb-5 block">
            <input type="checkbox" name="extraTime" defaultChecked={game.extraTime} />
            Papildlaiks
          </label>
        </SaveForm>
      </section>
      <section>
        <h2>Sastāvs · {sides[game.ourSide]}</h2>
        <AdminLink className="underline" href={`/admin/entries?id=${entryId}`}>
          Sacensību pieteikums · {registrations.length}
        </AdminLink>
        <p className="mt-2">✓ Pieteikts sacensībām. Ja numurs nav norādīts, izmanto pieteikuma numuru.</p>
        <ul>
          {lineup.map((row) =>
            record(
              "lineup",
              row.id,
              [
                row.number == null ? "" : `#${row.number}`,
                name(row.playerId),
                row.isStarter ? "Pamatsastāvs" : "Rezervē",
                row.isCaptain ? "Kapteinis" : "",
                row.isGoalkeeper ? "Vārtsargs" : "",
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          )}
        </ul>
        <SaveForm action={action("lineup")} label="Saglabāt spēlētāju">
          <div className="sheet-fields">
            <label>
              Spēlētājs
              <select name="playerId" required defaultValue="">
                <option disabled value="">
                  Izvēlies spēlētāju
                </option>
                {options}
              </select>
            </label>
            <NumberField title="Numurs" name="number" />
            <label>
              Dalība
              <select name="starter">
                <option value="yes">Pamatsastāvs</option>
                <option value="no">Rezervē</option>
              </select>
            </label>
          </div>
          <div className="mb-4 flex gap-5">
            <label>
              <input type="checkbox" name="captain" />
              Kapteinis
            </label>
            <label>
              <input type="checkbox" name="keeper" />
              Vārtsargs
            </label>
          </div>
          <p className="mb-4 text-black/60">Izvēloties spēlētāju atkārtoti, mainīsi viņa datus šajā spēlē.</p>
        </SaveForm>
      </section>
      <section>
        <h2>Spēles gaita</h2>
        <p className="my-3 text-black/65">
          Spēlētājam piesaistīti vārti tiek ieskaitīti sezonas statistikā. Gala rezultātu ievadi atsevišķi.
          Maiņai vispirms norādi spēlētāju, kurš nāk laukumā.
        </p>
        <ul>
          {events.map((row) =>
            record(
              "event",
              row.id,
              [
                row.minute === null
                  ? ""
                  : `${row.minute}${row.addedMinutes ? `+${row.addedMinutes}` : ""}${row.second !== null ? ":" + String(row.second).padStart(2, "0") : "′"}`,
                kinds[row.kind],
                sides[row.side],
                name(row.playerId) ?? row.playerName,
                name(row.secondPlayerId) ?? row.secondPlayerName,
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          )}
        </ul>
        <SaveForm action={action("event")} label="Pievienot notikumu">
          <div className="sheet-fields">
            <label>
              Komanda
              <select name="side" defaultValue={game.ourSide}>
                <option value="home">{game.homeTeam}</option>
                <option value="away">{game.awayTeam}</option>
              </select>
            </label>
            <label>
              Notikums
              <select name="kind">
                {Object.entries(kinds).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <NumberField name="minute" title="Minūte" />
            <NumberField name="addedMinutes" title="Kompensācijas minūtes" />
            <NumberField name="second" max={59} title="Sekundes" />
          </div>
          <div className="sheet-fields">
            <label>
              FK spēlētājs
              <select name="playerId">
                <option value="">Nav izvēlēts</option>
                {options}
              </select>
            </label>
            <label>
              Pretinieks vai cits spēlētājs
              <input name="playerName" maxLength={160} />
            </label>
          </div>
          <div className="sheet-fields">
            <label>
              Asistents vai nomainītais spēlētājs
              <select name="secondPlayerId">
                <option value="">Nav izvēlēts</option>
                {options}
              </select>
            </label>
            <label>
              Citas komandas otrais spēlētājs
              <input name="secondPlayerName" maxLength={160} />
            </label>
          </div>
        </SaveForm>
      </section>
      <div className="grid gap-x-6 md:grid-cols-2">
        <section>
          <h2>Komandas personāls</h2>
          <ul>
            {officials.map((row) =>
              record(
                "staff",
                row.id,
                [staff.find((p) => p.id === row.staffId)?.name, row.roleText].filter(Boolean).join(" · "),
              ),
            )}
          </ul>
          <SaveForm action={action("staff")} label="Pievienot darbinieku">
            <div className="sheet-fields">
              <label>
                Darbinieks
                <select required name="staffId" defaultValue="">
                  <option value="" disabled>
                    Izvēlies
                  </option>
                  {staff.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Amats
                <input name="role" maxLength={160} />
              </label>
            </div>
          </SaveForm>
        </section>
        <section>
          <h2>Tiesneši</h2>
          <ul>
            {refs.map((row) =>
              record("referee", row.id, [row.name, row.roleText].filter(Boolean).join(" · ")),
            )}
          </ul>
          <SaveForm action={action("referee")} label="Pievienot tiesnesi">
            <div className="sheet-fields">
              <label>
                Vārds un uzvārds
                <input required name="name" maxLength={160} />
              </label>
              <label>
                Loma
                <input name="role" maxLength={160} />
              </label>
            </div>
          </SaveForm>
        </section>
      </div>
      <section>
        <h2>Pretinieka protokols</h2>
        {links.map((l) => (
          <SaveForm key={l.id} action={refreshOpponent.bind(null, l.id)} label="Atjaunināt no LFF" />
        ))}
        {!imports.length && (
          <p className="mt-3 text-black/60">Šai spēlei nav importēta pretinieka protokola.</p>
        )}
        {imports.map(({ protocol: p }) => {
          const report = readReport(p.data);
          return (
            <details key={p.id}>
              <summary>
                {p.readAt
                  ? `Importēts ${new Date(p.readAt).toLocaleString("lv-LV")}`
                  : "Importēšana nav izdevusies"}
              </summary>
              {p.readAt && p.triedAt && p.triedAt > p.readAt && (
                <p>Pēdējā ielāde neizdevās. Redzama iepriekšējā versija.</p>
              )}
              {report ? (
                <div>
                  <strong>{report.team}</strong>
                  {report.players.map((v, i) => (
                    <p key={i}>
                      {v.number} · {v.name} · {v.starter ? "Pamatsastāvs" : "Rezerve"}
                    </p>
                  ))}
                  <p>Treneri · {report.coaches.join(", ")}</p>
                </div>
              ) : (
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words">{p.data}</pre>
              )}
            </details>
          );
        })}
      </section>
    </div>
  );
}
