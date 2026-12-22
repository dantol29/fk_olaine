import { createDatabase } from "@olaine/database/client";

export const db = createDatabase();
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
