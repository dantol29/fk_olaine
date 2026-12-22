import { Pencil } from "lucide-react";
import { AdminLink } from "@/components/admin/admin-link";

import { DeleteButton } from "@/components/admin/delete-button";
import { AdminSearch } from "@/components/admin/admin-search";
import { db } from "@/db/client";
import { teams } from "@/db/queries";

import {entryTeams} from "@olaine/database/schema";
import { deleteTeam } from "./actions";

export default async function AdminTeamsPage() {
  const rows = await db.select().from(teams).orderBy(teams.sort, teams.name);

  const linked=new Set((await db.select({id:entryTeams.teamId}).from(entryTeams)).map(row=>row.id));
  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-black">Komandas</h1>
        <AdminLink
          href="/admin/teams/new"
          className="rounded-none bg-club-red px-4 py-2 text-sm font-semibold text-white hover:bg-club-red-dark"
        >
          + Pievienot
        </AdminLink>
      </div>
      <AdminSearch placeholder="Meklēt komandas…" />

      <table className="w-full overflow-hidden rounded-none bg-white text-left text-sm shadow-none">
        <thead>
          <tr className="border-b border-black/15 text-black/45">
            <th className="p-4 font-semibold">Nosaukums</th>
            <th className="p-4 font-semibold">Secība</th>
            <th className="p-4" />
          </tr>
        </thead>
        <tbody>
          {rows.map((team) => (
            <tr data-admin-search-item={team.name} key={team.id} className="border-b border-black/10 last:border-0">
              <td className="p-4 font-semibold text-black">{team.name}<span className="ml-3 text-xs font-normal text-black/60">{team.sportName}</span>{team.isMain && <span className="ml-3 inline-block bg-black px-2 py-1 text-[10px] font-semibold text-white uppercase">Galvenā komanda</span>}</td>
              <td className="p-4 tabular-nums text-black/55">{team.sort}</td>
              <td className="p-4 text-right">
                <div className="flex items-center justify-end gap-4">
                  <AdminLink className="font-semibold text-club-navy underline underline-offset-4" href={`/admin/teams/${team.id}/roster`}>Sastāvs</AdminLink>
                  <AdminLink
                    href={`/admin/teams/${team.id}`}
                    aria-label={`Rediģēt komandu "${team.name}"`}
                    title="Rediģēt"
                    className="flex h-8 w-8 items-center justify-center rounded-none text-black transition hover:bg-[#f5f5f5]"
                  >
                    <Pencil className="h-4 w-4" />
                  </AdminLink>
                  {!linked.has(team.id)&&<DeleteButton
                    action={deleteTeam.bind(null, team.id)}
                    confirmMessage={`Dzēst komandu "${team.name}"? Tiks dzēsta sastāvu vēsture un saites ar pasākumiem.`}
                  />}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="p-4 text-center text-black/45">
                Vēl nav neviena komanda.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
