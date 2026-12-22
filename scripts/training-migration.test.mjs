import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preflight, migrate } from "./database/migrate.mjs";

for (const invalid of [false, true]) {
  test(
    invalid
      ? "ambiguous games roll back the entire translation"
      : "FK translation keeps training events, team links and match sides",
    () => {
      const db = new DatabaseSync(":memory:");
      try {
        db.exec(readFileSync(new URL("./database/legacy-test.sql", import.meta.url), "utf8"));
        db.exec(`
        INSERT INTO teams(id,name,created_at,is_main) VALUES(2,'U16',1,1);
        INSERT INTO coaches VALUES(4,'Name','Coach','A','UEFA','/portrait.jpg',1);
        INSERT INTO coach_teams VALUES(4,2);
        INSERT INTO trainings VALUES(7,'2026-03-01','10:00','11:00','School','Keep me',1);
        INSERT INTO training_teams VALUES(7,2);
        INSERT INTO training_coaches VALUES(7,4);
        UPDATE sqlite_sequence SET seq=100 WHERE name='trainings';
        INSERT INTO players(id,name,birthdate,created_at,nationality) VALUES(1,'Player','2000-01-01',1,'LV');
        INSERT INTO player_teams VALUES(1,2,9);
        INSERT INTO games(id,team_id,home_team,away_team,date,start_time,end_time,location,source,created_at)
          VALUES(3,2,'Riga','${invalid ? "Metta" : "FK Olaine"}','2026-02-01','10:00','11:00','Stadium','manual',1);
      `);
        const get = (sql) => db.prepare(sql).get();
        if (invalid) {
          assert.throws(() => migrate(db), /Cannot identify/);
          assert.equal(get("SELECT away_team FROM games").away_team, "Metta");
          assert.equal(get("PRAGMA user_version").user_version, 0);
        } else {
          migrate(db);
          migrate(db);
          assert.equal(get("SELECT main_team_id FROM sports").main_team_id, 2);
          assert.equal(get("SELECT count(*) n FROM team_rosters").n, 1);
          assert.equal(
            get("SELECT team_id FROM entry_teams JOIN games ON entry_id=away_entry_id").team_id,
            2,
          );
          assert.equal(get("SELECT staff_id FROM staff_positions").staff_id, 4);
          assert.equal(get("SELECT description FROM events").description, "Treneris: Name");
          assert.equal(get("SELECT team_id FROM event_teams").team_id, 2);
          assert.equal(get("SELECT notes FROM events").notes, "Keep me");
          assert.deepEqual(
            db
              .prepare("PRAGMA database_list")
              .all()
              .map((row) => row.name)
              .filter((name) => name !== "temp"),
            ["main"],
          );
        }
        if (invalid) {
          assert.equal(get("SELECT coach_id FROM training_coaches WHERE training_id=7").coach_id, 4);
          assert.equal(get("SELECT team_id FROM training_teams WHERE training_id=7").team_id, 2);
          assert.equal(get("SELECT notes FROM trainings WHERE id=7").notes, "Keep me");
        }
        assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
      } finally {
        db.close();
      }
    },
  );
}

test("preflight validates the translated snapshot without changing the source", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fk-snapshot-"));
  try {
    const file = join(dir, "original.db");
    const db = new DatabaseSync(file);
    try {
      db.exec(readFileSync(new URL("./database/legacy-test.sql", import.meta.url), "utf8"));
      db.exec(`
 INSERT INTO teams(id,name,created_at,is_main) VALUES(2,'U16',1,1);
 INSERT INTO games(id,team_id,home_team,away_team,date,start_time,end_time,location,source,created_at)
 VALUES(3,2,'Riga','FK Olaine','2026-02-01','10:00','11:00','Stadium','lff',1);
 INSERT INTO club_logos VALUES(1,'/club.jpg',1);
 INSERT INTO club_logo_names VALUES(1,1,'Riga'),(2,1,'Riga FC');
 `);
    } finally {
      db.close();
    }
    const before = readFileSync(file);
    const counts = await preflight(file);
    assert.equal(counts.games, 1);
    assert.equal(counts.opponents, 1);
    assert.equal(counts.photos, 1);
    assert.equal(counts.sources, 1);
    assert.deepEqual(readFileSync(file), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
