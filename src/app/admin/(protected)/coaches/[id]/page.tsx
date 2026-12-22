import { notFound } from "next/navigation";

import { db } from "@/db/client";
import { roster, teams } from "@/db/queries";

import { CoachForm } from "./coach-form";

export default async function AdminCoachFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const teamOptions = await db.select().from(teams).orderBy(teams.sort, teams.name);

  if (id === "new") {
    return <CoachForm mode="create" teamOptions={teamOptions.map(t=>({...t,name:t.name+" · "+t.sportName}))} />;
  }

  const coachId = Number(id);
  const coach = await roster(true).then(club=>club.coaches.find(row=>row.id===coachId));
  if (!coach) notFound();

  return <CoachForm mode="edit" coach={coach} teamOptions={teamOptions.map(t=>({...t,name:t.name+" · "+t.sportName}))} />;
}
