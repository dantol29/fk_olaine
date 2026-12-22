import { venueAliases } from "@olaine/database/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { teams, staff, events, eventTeams, venues } from "@olaine/database/schema";
import type { TrainingInput } from "./training-input";
export const TRAINING_TITLE = "Treniņš";

export async function saveTraining<T extends Record<string, unknown>>(
  db: LibSQLDatabase<T>,
  input: TrainingInput,
  id?: number,
) {
  const { teamIds, coachIds, location, ...fields } = input;
  if (!teamIds.length) throw new Error("A training needs at least one team.");
  return db.transaction(async (tx) => {
    const members = await tx.select({ id: teams.id }).from(teams).where(inArray(teams.id, teamIds));
    if (members.length !== teamIds.length) throw new Error("Invalid training teams");
    const coaches = await tx.select({ name: staff.name }).from(staff).where(inArray(staff.id, coachIds));
    if (coaches.length !== coachIds.length) throw new Error("Invalid training coaches");
    const createdAt = Date.now();
    const [known] = await tx
      .select({ id: venueAliases.ownerId })
      .from(venueAliases)
      .where(and(eq(venueAliases.kind, "name"), eq(venueAliases.value, location)));
    const [venue] = known
      ? [known]
      : await tx
          .insert(venues)
          .values({ name: location, createdAt })
          .onConflictDoUpdate({ target: venues.name, set: { name: location } })
          .returning({ id: venues.id });
    const values = {
      ...fields,
      title: TRAINING_TITLE,
      venueId: venue.id,
      description: coaches.map((c) => "Treneris: " + c.name).join("\n") || null,
    };
    const [row] =
      id === undefined
        ? await tx
            .insert(events)
            .values({ ...values, createdAt })
            .returning({ id: events.id })
        : await tx
            .update(events)
            .set(values)
            .where(and(eq(events.id, id), eq(events.title, TRAINING_TITLE)))
            .returning({ id: events.id });
    if (!row) throw new Error("Training not found");
    await tx.delete(eventTeams).where(eq(eventTeams.eventId, row.id));
    await tx.insert(eventTeams).values(teamIds.map((teamId) => ({ teamId, eventId: row.id })));
    return row.id;
  });
}
