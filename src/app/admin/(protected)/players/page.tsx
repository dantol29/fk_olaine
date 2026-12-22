import { roster } from "@/db/queries";
import { Pencil, UserRound } from "lucide-react";
import Image from "next/image";
import { AdminLink } from "@/components/admin/admin-link";

import { DeleteButton } from "@/components/admin/delete-button";
import { AdminSearch } from "@/components/admin/admin-search";

import { deletePlayer } from "./actions";

export default async function AdminPlayersPage() {
  const {teams:teamRows,players}=await roster(true);

  const teamsWithPlayers = teamRows.map((team) => ({
    id: team.id,
    name: team.name+" · "+team.sportName,
    players: team.playerTeams
      .map(pt=>({...pt.player,number:pt.number??pt.player.number,photoUrl:pt.photoUrl??pt.player.photoUrl}))
      .filter((player) => player !== null)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "lv")),
  }));

  teamsWithPlayers.push({id:0,name:"Bez komandas šajā sezonā",players:players.filter(p=>!p.playerTeams.length)});
  const totalPlayers = teamsWithPlayers.reduce((sum, team) => sum + team.players.length, 0);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-black">Spēlētāji</h1>
        <AdminLink
          href="/admin/players/new"
          className="rounded-none bg-club-red px-4 py-2 text-sm font-semibold text-white hover:bg-club-red-dark"
        >
          + Pievienot
        </AdminLink>
      </div>
      <AdminSearch placeholder="Meklēt spēlētājus…" />

      {totalPlayers === 0 ? (
        <p className="rounded-none bg-white p-8 text-center text-sm text-black/45 shadow-none">
          Vēl nav neviena spēlētāja.
        </p>
      ) : (
        teamsWithPlayers.map((team) =>
          team.players.length === 0 ? null : (
            <div key={team.id} data-admin-search-group className="mb-8">
              <div className="mb-3 flex items-baseline gap-3">
                <h2 className="text-lg font-bold text-black">{team.name}</h2>
                <span className="text-sm text-black/45">{team.players.length} spēlētāji</span>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {team.players.map((player) => (
                  <div
                    key={player.id}
                    data-admin-search-item={`${player.name} ${player.birthdate} ${team.name} ${player.number ?? ""}`}
                    className="overflow-hidden rounded-none border border-black/15 bg-white shadow-none"
                  >
                    <div className="relative aspect-square bg-[#f5f5f5]">
                      {player.photoUrl ? (
                        <Image
                          src={player.photoUrl}
                          alt={player.name}
                          fill
                          sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <UserRound className="h-10 w-10 text-club-muted" strokeWidth={1.5} />
                        </div>
                      )}
                      {player.number !== null && (
                        <span className="absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full bg-black text-xs font-bold text-white">
                          {player.number}
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="truncate text-sm font-semibold text-black">
                        {player.name}{!player.isVisible&&<span className="ml-1 text-xs text-club-red">Slēpts</span>}
                      </p>
                      <p className="text-xs text-black/55">{player.birthdate} · #{player.id}</p>
                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-black/10 pt-2">
                        <AdminLink
                          href={`/admin/players/${player.id}`}
                          aria-label={`Rediģēt spēlētāju "${player.name}"`}
                          title="Rediģēt"
                          className="flex h-8 w-8 items-center justify-center rounded-none text-black transition hover:bg-[#f5f5f5]"
                        >
                          <Pencil className="h-4 w-4" />
                        </AdminLink>
                        <DeleteButton
                          action={deletePlayer.bind(null, player.id)}
                          confirmMessage={`Dzēst spēlētāju "${player.name}"?`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ),
        )
      )}
    </div>
  );
}
