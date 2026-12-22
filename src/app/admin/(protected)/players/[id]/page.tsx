import {NATIONALITIES} from "@/lib/nationality";
import {eq} from "drizzle-orm";
import {players} from "@olaine/database/schema";
import {requireAdminSession} from "@/lib/auth";
import { notFound } from "next/navigation";

import { db } from "@/db/client";
import { roster, teams } from "@/db/queries";

import { PlayerForm } from "./player-form";

export default async function AdminPlayerFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminSession();
  const { id } = await params;
  const teamOptions = await db.select().from(teams).orderBy(teams.sort, teams.name);

  if (id === "new") {
    return <PlayerForm nationalities={NATIONALITIES} mode="create" teamOptions={teamOptions.map(t=>({...t,name:t.name+" · "+t.sportName}))} />;
  }

  const playerId = Number(id);
  const player = await roster(true).then(club=>club.players.find(row=>row.id===playerId));
  if (!player) notFound();

  const [privateFields]=await db.select({adminNote:players.adminNote}).from(players).where(eq(players.id,playerId));
  return <PlayerForm nationalities={NATIONALITIES} mode="edit" player={{...player,...privateFields}} teamOptions={teamOptions.map(t=>({...t,name:t.name+" · "+t.sportName}))} />;
}
