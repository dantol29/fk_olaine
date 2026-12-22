import { eq, and, isNull, desc } from "drizzle-orm";
import { Pencil } from "lucide-react";
import { AdminLink } from "@/components/admin/admin-link";

import { DeleteButton } from "@/components/admin/delete-button";
import { AdminSearch } from "@/components/admin/admin-search";
import { db } from "@/db/client";
import { leagueSources, teams } from "@/db/queries";
import { syncRuns } from "@olaine/database/schema";

import { deleteLeagueSource } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminLeagueSourcesPage() {
  const [rows, [cronStatus], [lastSuccess]] = await Promise.all([
    db
      .select({
        id: leagueSources.id,
        label: leagueSources.label,
        season: leagueSources.seasonName,
        scheduled: leagueSources.isScheduled,
        current: leagueSources.activeSeason,
        url: leagueSources.url,
        standingsUrl: leagueSources.standingsUrl,
        topScorersUrl: leagueSources.topScorersUrl,
        displayOrder: leagueSources.displayOrder,
        teamName: teams.name,
      })
      .from(leagueSources)
      .innerJoin(teams, eq(leagueSources.teamId, teams.id))
      .orderBy(leagueSources.displayOrder, leagueSources.label),
    db.select().from(syncRuns).where(isNull(syncRuns.sourceId)).orderBy(desc(syncRuns.id)).limit(1),
    db
      .select()
      .from(syncRuns)
      .where(and(isNull(syncRuns.sourceId), eq(syncRuns.status, "success")))
      .orderBy(desc(syncRuns.id))
      .limit(1),
  ]);

  const statusLabels = {
    running: "Notiek sinhronizācija",
    success: "Veiksmīgi",
    partial: "Daļēji veiksmīgi",
    error: "Neizdevās",
  } as const;
  const statusColors = {
    running: "bg-blue-50 text-blue-700",
    success: "bg-emerald-50 text-emerald-700",
    partial: "bg-amber-50 text-amber-700",
    error: "bg-red-50 text-red-700",
  } as const;
  const formatDate = (timestamp: number | null) =>
    timestamp
      ? new Intl.DateTimeFormat("lv-LV", {
          dateStyle: "medium",
          timeStyle: "medium",
          timeZone: "Europe/Riga",
        }).format(new Date(timestamp))
      : "—";

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-black">Līgu avoti</h1>
        <AdminLink
          href="/admin/league-sources/new"
          className="rounded-none bg-club-red px-4 py-2 text-sm font-semibold text-white hover:bg-club-red-dark"
        >
          + Pievienot
        </AdminLink>
      </div>
      <div className="mb-6 rounded-none border border-black/15 bg-white p-4 shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-black">Pēdējā automātiskā LFF sinhronizācija</p>
            <p className="mt-1 text-sm text-black/55">
              {cronStatus
                ? formatDate(cronStatus.finishedAt ?? cronStatus.startedAt)
                : "Cron vēl nav palaists"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {cronStatus && cronStatus.proposalsCount > 0 && (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                {cronStatus.proposalsCount} spēles jāpārskata
              </span>
            )}
            {cronStatus && (
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusColors[cronStatus.status]}`}>
                {statusLabels[cronStatus.status]}
              </span>
            )}
          </div>
        </div>
        {cronStatus && (
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-black/10 pt-3 text-xs text-black/55">
            <span>Importētas spēles: {cronStatus.addedCount}</span>
            <span>Pēdējā pilnībā veiksmīgā reize: {formatDate(lastSuccess?.finishedAt ?? null)}</span>
          </div>
        )}
        {cronStatus && cronStatus.proposalsCount > 0 && (
          <p className="mt-3 rounded-none bg-amber-50 p-3 text-xs text-amber-700">
            LFF tagad rāda citu laiku vai stadionu {cronStatus.proposalsCount} jau importētai spēlei —
            pārskati un piemēro izmaiņas attiecīgā līgas avota &quot;Ielādēt spēles&quot; ekrānā (zemāk).
          </p>
        )}
        {cronStatus?.errorText && (
          <p className="mt-3 whitespace-pre-wrap rounded-none bg-red-50 p-3 text-xs text-red-700">
            {cronStatus.errorText}
          </p>
        )}
        {cronStatus?.emailError && (
          <p className="mt-3 whitespace-pre-wrap rounded-none bg-red-50 p-3 text-xs text-red-700">
            <span className="font-bold">E-pasta paziņojums neizdevās:</span> {cronStatus.emailError}
          </p>
        )}
      </div>
      <AdminSearch placeholder="Meklēt līgu avotus…" />

      <div className="max-w-full overflow-x-auto">
        <table className="w-full overflow-hidden rounded-none bg-white text-left text-sm shadow-none">
          <thead>
            <tr className="border-b border-black/15 text-black/45">
              <th className="p-4 font-semibold">Secība</th>
              <th className="p-4 font-semibold">Nosaukums</th>
              <th className="p-4 font-semibold">Komanda</th>
              <th className="p-4 font-semibold">URL</th>
              <th className="p-4" />
            </tr>
          </thead>
          <tbody>
            {rows.map((source) => (
              <tr
                data-admin-search-item={`${source.label} ${source.teamName} ${source.url} ${source.standingsUrl ?? ""} ${source.topScorersUrl ?? ""}`}
                key={source.id}
                className="border-b border-black/10 last:border-0"
              >
                <td className="p-4 text-black/55">{source.displayOrder}</td>
                <td className="p-4 font-semibold text-black">
                  {source.label}
                  <span className="block text-xs font-normal text-black/60">
                    {source.season} ·{" "}
                    {!source.current ? "Arhīvs" : source.scheduled ? "Automātiski" : "Manuāli"}
                  </span>
                </td>
                <td className="p-4 text-black/55">{source.teamName}</td>
                <td className="max-w-xs truncate p-4 text-black/55">{source.url}</td>
                <td className="p-4 text-right">
                  <div className="flex items-center justify-end gap-4">
                    <AdminLink
                      href={`/admin/league-sources/${source.id}/import`}
                      className="text-sm font-semibold text-club-red hover:underline"
                    >
                      Ielādēt spēles
                    </AdminLink>
                    {source.standingsUrl && (
                      <AdminLink
                        href={`/admin/league-sources/${source.id}/test-standings`}
                        className="text-sm font-semibold text-black hover:underline"
                      >
                        Testēt tabulu
                      </AdminLink>
                    )}
                    <AdminLink
                      href={`/admin/league-sources/${source.id}`}
                      aria-label={`Rediģēt līgas avotu "${source.label}"`}
                      title="Rediģēt"
                      className="flex h-8 w-8 items-center justify-center rounded-none text-black transition hover:bg-[#f5f5f5]"
                    >
                      <Pencil className="h-4 w-4" />
                    </AdminLink>
                    <DeleteButton
                      action={deleteLeagueSource.bind(null, source.id)}
                      confirmMessage={`Dzēst līgas avotu "${source.label}"?`}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="p-4 text-center text-black/45">
                  Vēl nav neviena līgas avota.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
