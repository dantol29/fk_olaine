import { SCHEMA_STATEMENTS } from "@olaine/database/schema-sql";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "@olaine/database/client";
import { saveTraining } from "./training-store";

test("saves and edits one shared session atomically, retaining reusable venues", async () => {
  const db = createDatabase({ url: "file::memory:" });
  const client = db.$client;
  try {
    for (const statement of SCHEMA_STATEMENTS) await client.execute(statement);
    await client.executeMultiple(`
      PRAGMA foreign_keys=ON;
      INSERT INTO sports(id,key,name,created_at) VALUES(1,'football','Futbols',1);
      INSERT INTO teams(id,sport_id,name,gender,created_at) VALUES (1,1,'A','mixed',1),(2,1,'B','mixed',1),(3,1,'C','mixed',1);
      INSERT INTO staff(id,name,status,is_visible,created_at) VALUES(1,'One','active',1,1),(2,'Two','active',1,1);
    `);
    const input = {
      teamIds: [1, 2],
      coachIds: [1],
      date: "2026-11-10",
      startTime: "18:00",
      endTime: "19:00",
      location: "Skola",
      notes: null,
    };
    const id = await saveTraining(db, input);
    assert.equal((await client.execute("SELECT * FROM events")).rows.length, 1);
    assert.deepEqual(
      (await client.execute("SELECT team_id FROM event_teams ORDER BY team_id")).rows.map((r) => r.team_id),
      [1, 2],
    );
    await saveTraining(db, { ...input, teamIds: [2, 3], coachIds: [2] }, id);
    assert.deepEqual(
      (await client.execute("SELECT team_id FROM event_teams ORDER BY team_id")).rows.map((r) => r.team_id),
      [2, 3],
    );
    assert.equal(
      (await client.execute("SELECT description FROM events")).rows[0].description,
      "Treneris: Two",
    );
    await assert.rejects(saveTraining(db, { ...input, teamIds: [999], location: "Invalid venue" }, id));
    assert.deepEqual(
      (await client.execute("SELECT team_id FROM event_teams ORDER BY team_id")).rows.map((r) => r.team_id),
      [2, 3],
    );
    assert.equal(
      (await client.execute("SELECT description FROM events")).rows[0].description,
      "Treneris: Two",
    );
    await assert.rejects(client.execute("DELETE FROM teams WHERE id = 2"));
    assert.equal((await client.execute("SELECT * FROM events")).rows.length, 1);
    await client.execute("DELETE FROM events");
    assert.equal((await client.execute("SELECT * FROM event_teams")).rows.length, 0);
    assert.deepEqual(
      (await client.execute("SELECT name FROM venues")).rows.map((r) => r.name),
      ["Skola"],
    );
  } finally {
    client.close();
  }
});
