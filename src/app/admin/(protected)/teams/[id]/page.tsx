import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { db } from "@/db/client";
import { teams } from "@/db/queries";

import {sports} from "@olaine/database/schema";
import { TeamForm } from "./team-form";

export default async function AdminTeamFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const options=await db.select({id:sports.id,name:sports.name}).from(sports);
  if (id === "new") {
    return <TeamForm sports={options} mode="create" />;
  }

  const teamId = Number(id);
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId));
  if (!team) notFound();

  return <TeamForm sports={options} mode="edit" team={team} />;
}
