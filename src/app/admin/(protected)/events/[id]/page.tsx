import { notFound } from "next/navigation";

import { db } from "@/db/client";
import { eventWithTeams, teams } from "@/db/queries";

import { EventForm } from "./event-form";

export default async function AdminEventFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const teamOptions = await db.select().from(teams).orderBy(teams.sort, teams.name);

  if (id === "new") {
    return <EventForm mode="create" teamOptions={teamOptions} />;
  }

  const eventId = Number(id);
  const event = await eventWithTeams(eventId);
  if (!event) notFound();

  return <EventForm mode="edit" event={{ ...event, teamIds: event.eventTeams.map((link) => link.teamId) }} teamOptions={teamOptions} />;
}
