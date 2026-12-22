import { extraTables, importExtras } from "./import-extras.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { migrateDatabase } from "@olaine/database/migrate";
import { pathToFileURL } from "node:url";
import { SCHEMA_STATEMENTS, SCHEMA_VERSION } from "@olaine/database/schema-sql";
import { installImporters } from "./legacy-import.mjs";

const projections = new Set(
  "teams players coaches player_teams coach_teams league_sources games articles partners club_pages events site_settings".split(
    " ",
  ),
);
const tables = [...projections, "event_teams", ...extraTables, "polls", "poll_options", "admin_login_limits"];
const structure = (db) =>
  db.prepare(`SELECT name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name`).all();

function initialize(db, year) {
  for (const statement of SCHEMA_STATEMENTS) db.exec(statement);

  const time = Date.now();
  db.prepare("INSERT INTO sports(id,key,name,created_at) VALUES(1,'football','Futbols',?)").run(time);
  db.prepare("INSERT INTO seasons(id,sport_id,name,created_at) VALUES(1,1,?,?)").run(year, time);
  db.exec(`UPDATE sports SET current_season_id=1; PRAGMA user_version=${SCHEMA_VERSION};`);
}

function verify(db) {
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
}

function normalize(table, row) {
  if (table === "club_pages") {
    const raw = row.images?.trim();
    row.images = JSON.stringify(
      raw?.startsWith("{")
        ? JSON.parse(raw)
        : {
            version: 1,
            layout: raw ? "sidebar" : "gallery",
            actions: [],
            photos: (raw || "")
              .split("\n")
              .filter(Boolean)
              .map((src) => ({ src: src.trim(), alt: "", caption: "" })),
          },
    );
  }
  return row;
}

function copyRows(db, table, rows) {
  if (!rows.length) return;
  const target = projections.has(table) ? "fk_" + table : table;
  const keys = Object.keys(rows[0]);
  const columns = keys.map((k) => '"' + k.replaceAll('"', '""') + '"').join(",");
  const insert = db.prepare(`INSERT INTO ${target}(${columns}) VALUES(${keys.map(() => "?")})`);
  for (const row of rows) {
    normalize(table, row);
    try {
      insert.run(...keys.map((k) => row[k]));
    } catch (error) {
      throw new Error(`Cannot translate ${table} row ${row.id ?? ""}: ${error.message}`, { cause: error });
    }
  }
  const actual = db.prepare(`SELECT ${columns} FROM ${target}`).all();
  const serialize = (records) =>
    records
      .map((row) => {
        if (table === "club_pages") row.images = JSON.parse(row.images);
        return JSON.stringify(row);
      })
      .sort();
  const expected = serialize(rows),
    result = serialize(actual);
  assert.equal(result.length, expected.length, table + " count mismatch");
  assert.ok(
    expected.every((value, i) => value === result[i]),
    table + " round-trip mismatch",
  );
}

// Rebuild only a recognized FK database. The source and destination are in
// one SQLite transaction. No data leaves this file except the rollback copy.
export function migrate(db, { fresh = false } = {}) {
  db.exec("PRAGMA busy_timeout=30000; PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
  try {
    verify(db);
    const schema = structure(db);
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version === SCHEMA_VERSION) {
      const expected = new DatabaseSync(":memory:");
      try {
        initialize(expected, "2026");
        assert.deepEqual(
          schema,
          structure(expected),
          "Unexpected FK schema. Refusing to modify this database.",
        );
      } finally {
        expected.close();
      }
    } else {
      assert.equal(version, 0, "Unknown database version");
      if (!schema.length) {
        assert.ok(fresh, "Empty database requires --new-install");
        initialize(db, String(new Date().getFullYear()));
      } else {
        const names = db
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
          .all()
          .map((r) => r.name);
        assert.deepEqual(names.sort(), [...tables].sort(), "Expected FK 0.1.4 tables");
        assert.ok(
          !db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('view','trigger')").get(),
          "Unexpected views or triggers",
        );
        const rows = Object.fromEntries(tables.map((t) => [t, db.prepare("SELECT * FROM " + t).all()]));
        assert.ok(
          !rows.events.some((e) => e.title === "Treniņš"),
          "Rename the legacy event titled Treniņš before migration. This title is reserved for training sessions.",
        );
        const years = new Set(rows.games.map((g) => g.date.slice(0, 4)));
        assert.ok(years.size <= 1, "Multiple seasons need explicit roster and league assignments");
        const sequences = db.prepare("SELECT * FROM sqlite_sequence").all();
        for (const t of [...tables].reverse()) db.exec("DROP TABLE " + t);
        initialize(db, [...years][0] ?? String(new Date().getFullYear()));
        // The temporary import statements exist only for this translation.
        db.exec(
          "CREATE TEMP TABLE import_fixtures(game_id INTEGER PRIMARY KEY, display_name TEXT, source TEXT,league TEXT)",
        );
        installImporters(db);
        for (const row of rows.coaches) {
          delete row.license;
          delete row.authority;
        }
        for (const row of rows.player_teams) delete row.goals;
        for (const row of rows.league_sources) delete row.is_main_league;
        for (const t of tables) if (!extraTables.includes(t)) copyRows(db, t, rows[t]);
        rows.fixtures = db.prepare("SELECT * FROM import_fixtures").all();
        importExtras(db, rows);
        for (const [table, count] of Object.entries({
          events: rows.events.length + rows.trainings.length,
          event_teams: rows.event_teams.length + rows.training_teams.length,
          staff: rows.coaches.length,
          team_rosters: rows.player_teams.length,
          games: rows.games.length,
          game_sources: rows.games.filter((g) => g.league_source_id != null || g.source === "lff").length,
        }))
          assert.equal(
            db.prepare("SELECT count(*) n FROM " + table).get().n,
            count,
            table + " translated count mismatch",
          );
        const expected = new DatabaseSync(":memory:");
        try {
          initialize(expected, "2026");
          assert.deepEqual(structure(db), structure(expected), "Unexpected schema after translation");
        } finally {
          expected.close();
        }
        for (const t of projections) db.exec("DROP VIEW temp.fk_" + t);
        db.exec("DROP TABLE temp.import_fixtures");
        for (const { name, seq } of sequences) {
          const target = { coaches: "staff", league_sources: "sources" }[name] ?? name;
          if (extraTables.includes(name)) continue;
          db.prepare(
            `INSERT INTO sqlite_sequence(name,seq) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name=?)`,
          ).run(target, seq, target);
          db.prepare(`UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name=?`).run(seq, target);
        }
      }
    }
    verify(db);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

async function translate(file, { fresh = false, rehearsal = false } = {}) {
  const db = new DatabaseSync(file);
  try {
    const legacy = !db.prepare("PRAGMA user_version").get().user_version && structure(db).length > 0;
    if (legacy && !rehearsal) {
      const rollback = file + ".before-1.1.0-" + Date.now() + ".bak";
      await backup(db, rollback);
      console.log("Rollback copy saved at", rollback);
    }
    migrate(db, { fresh });
  } finally {
    db.close();
  }
  const result = await migrateDatabase({ url: "file:" + file });
  assert.equal(result, "unchanged", "Expected native 1.1.0 schema");
}

export async function preflight(file) {
  const folder = mkdtempSync(join(tmpdir(), "fk-preflight-"));
  try {
    const copy = join(folder, "trial.db");
    const source = new DatabaseSync(file, { readOnly: true });
    try {
      await backup(source, copy);
    } finally {
      source.close();
    }
    await translate(copy, { rehearsal: true });
    const trial = new DatabaseSync(copy, { readOnly: true });
    try {
      const counts = Object.fromEntries(
        [
          "teams",
          "players",
          "staff",
          "team_rosters",
          "games",
          "events",
          "articles",
          "partners",
          "club_pages",
          "photos",
          "opponents",
          "sources",
        ].map((table) => [table, trial.prepare("SELECT count(*) n FROM " + table).get().n]),
      );
      console.log("Trial migration passed upstream validation.", counts);
      return counts;
    } finally {
      trial.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url =
    process.env.TURSO_DATABASE_URL ?? (process.env.NODE_ENV === "production" ? "" : "file:./local.db");
  assert.ok(url.startsWith("file:") && !url.includes("?"), "Set TURSO_DATABASE_URL to the local SQLite file");
  const file = url.slice(5);
  const fresh = process.argv.includes("--new-install");
  assert.ok(
    process.argv.slice(2).every((arg) => ["--new-install", "--dry-run"].includes(arg)),
    "Unknown migration argument",
  );
  assert.ok(fresh || existsSync(file), "Missing database");
  if (process.argv.includes("--dry-run")) await preflight(file);
  else {
    if (existsSync(file)) {
      const check = new DatabaseSync(file, { readOnly: true });
      let legacy;
      try {
        legacy = !check.prepare("PRAGMA user_version").get().user_version && structure(check).length > 0;
      } finally {
        check.close();
      }
      if (legacy) await preflight(file);
    }
    await translate(file, { fresh });
    console.log("Upstream 1.1.0 schema, integrity and foreign keys verified.");
  }
}
