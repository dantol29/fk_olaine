import {AdminLink} from "@/components/admin/admin-link";
import {sports,championships,venues} from "@olaine/database/schema";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { WeekCalendar } from "@/components/week-calendar";
import { db } from "@/db/client";
import { games, leagueSources, teams } from "@/db/queries";
import { getScheduleForWeekBrowsing, type CalendarEvent } from "@/lib/calendar";

import { GameForm } from "./game-form";

export default async function AdminGameFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const teamOptions = await db.select().from(teams).orderBy(teams.sort, teams.name);

  const leagueOptions = await db.select().from(leagueSources).orderBy(leagueSources.label);

  const competitions=await db.select({sportId:sports.id,name:championships.name,current:championships.isCurrent}).from(championships).innerJoin(sports,eq(sports.currentSeasonId,championships.seasonId));
  const places=await db.select({name:venues.name}).from(venues).orderBy(venues.name);
  let game = null;
  if (id !== "new") {
    const gameId = Number(id);
    [game] = await db.select().from(games).where(eq(games.id, gameId));
    if (!game) notFound();
  }

  let events: CalendarEvent[] = [];
  try {
    events = await getScheduleForWeekBrowsing();
  } catch {
    events = [];
  }

  return (
    <div>
      {game&&<AdminLink href={`/admin/games/${game.id}/protocol`} className="mb-5 inline-block font-semibold underline underline-offset-4">Spēles protokols →</AdminLink>}
      <datalist id="venues">{places.map(p=><option key={p.name} value={p.name}/>)}</datalist>
      {game ? (
        <GameForm competitions={competitions} mode="edit" game={game} teamOptions={teamOptions} leagueOptions={leagueOptions} />
      ) : (
        <GameForm competitions={competitions} mode="create" teamOptions={teamOptions} leagueOptions={leagueOptions} />
      )}

      <div className="mt-10">
        <h2 className="mb-4 text-lg font-bold text-black">
          Esošais grafiks (lai zinātu, kas jau ir aizņemts)
        </h2>
        <WeekCalendar events={events} teamOrder={teamOptions.map((team) => team.name)} />
      </div>
    </div>
  );
}
