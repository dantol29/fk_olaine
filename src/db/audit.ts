import { auditLog } from "@olaine/database/schema";
import type { Transaction } from "./client";

function snapshot(value: unknown) {
  if (value == null) return null;
  return JSON.stringify(value, (key, v) =>
    /password|hash|secret|token|adminNote/i.test(key) ? undefined : v,
  );
}
export async function audit(
  tx: Pick<Transaction, "insert">,
  userId: number | null,
  tableName: string,
  key: string | number,
  action: "create" | "update" | "delete",
  before?: unknown,
  after?: unknown,
  sourceId?: number,
) {
  await tx
    .insert(auditLog)
    .values({
      actor: sourceId ? "sync" : userId ? "admin" : "system",
      actorUserId: userId,
      actorSourceId: sourceId,
      tableName,
      recordKey: String(key),
      action,
      beforeJson: snapshot(before),
      afterJson: snapshot(after),
      createdAt: Date.now(),
    });
}
