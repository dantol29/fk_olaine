import "dotenv/config";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

const url =
  process.env.TURSO_DATABASE_URL ?? (process.env.NODE_ENV === "production" ? "" : "file:./local.db");
assert.ok(url.startsWith("file:"), "Set TURSO_DATABASE_URL to the local SQLite file");
const file = url.slice(5);
const db = new DatabaseSync(file, { readOnly: true });
try {
  db.exec("BEGIN");
  for (const schema of ["main"]) {
    assert.deepEqual(db.prepare(`PRAGMA ${schema}.foreign_key_check`).all(), []);
    assert.equal(db.prepare(`PRAGMA ${schema}.integrity_check`).get().integrity_check, "ok");
  }
  db.exec("COMMIT");
  console.log("SQLite integrity and foreign keys verified.");
} finally {
  db.close();
}
