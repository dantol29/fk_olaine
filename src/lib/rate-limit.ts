import "server-only";
import { adminLoginLimits as limits } from "@olaine/database/schema";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
export async function checkRateLimit(key: string) {
  const now = Date.now(),
    resetAt = now + 600000;
  const [row] = await db
    .insert(limits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: limits.key,
      set: {
        count: sql`case when reset_at<=${now} then 1 else count+1 end`,
        resetAt: sql`case when reset_at<=${now} then ${resetAt} else reset_at end`,
      },
    })
    .returning();
  return row.count <= 10;
}
export async function resetRateLimit(key: string) {
  await db.delete(limits).where(eq(limits.key, key));
}
