import assert from "node:assert/strict";

export const extraTables = [
  "club_logos",
  "club_logo_names",
  "trainings",
  "training_locations",
  "training_teams",
  "training_coaches",
  "cron_job_statuses",
];

export function importExtras(db, rows) {
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const venue = (name, time) => {
    run("INSERT INTO venues(name,created_at) VALUES(?,?) ON CONFLICT(name) DO NOTHING", name, time);
    return get("SELECT id FROM venues WHERE name=?", name).id;
  };
  for (const v of rows.training_locations) venue(v.name, v.created_at);
  for (const t of rows.trainings) {
    const coaches = rows.training_coaches
      .filter((c) => c.training_id === t.id)
      .map((c) => "Treneris: " + get("SELECT name FROM staff WHERE id=?", c.coach_id).name);
    const id = run(
      "INSERT INTO events(title,date,start_time,end_time,venue_id,notes,description,created_at) VALUES('Treniņš',?,?,?,?,?,?,?)",
      t.date,
      t.start_time,
      t.end_time,
      venue(t.location, t.created_at),
      t.notes,
      coaches.join("\n") || null,
      t.created_at,
    ).lastInsertRowid;
    for (const link of rows.training_teams.filter((l) => l.training_id === t.id))
      run("INSERT INTO event_teams(event_id,team_id) VALUES(?,?)", id, link.team_id);
  }
  for (const logo of rows.club_logos) {
    const names = rows.club_logo_names.filter((n) => n.club_logo_id === logo.id).map((n) => n.name);
    assert.ok(names.length, "Logo without a club name");
    run(
      "INSERT INTO photos(url,created_at) VALUES(?,?) ON CONFLICT(url) DO NOTHING",
      logo.logo_url,
      logo.created_at,
    );
    const photo = get("SELECT id FROM photos WHERE url=?", logo.logo_url).id;
    const name =
      names.find((n) => get("SELECT id FROM opponents WHERE sport_id=1 AND name=?", n)) ?? names[0];
    run(
      "INSERT INTO opponents(sport_id,name,logo_photo_id,created_at) VALUES(1,?,?,?) ON CONFLICT(sport_id,name) DO UPDATE SET logo_photo_id=excluded.logo_photo_id",
      name,
      photo,
      logo.created_at,
    );
    const id = get("SELECT id FROM opponents WHERE sport_id=1 AND name=?", name).id;
    for (const alias of names)
      if (alias !== name)
        run(
          "INSERT INTO opponent_aliases(opponent_id,kind,value,created_at) VALUES(?,'name',?,?)",
          id,
          alias,
          logo.created_at,
        );
  }
  for (const job of rows.cron_job_statuses) {
    if (job.job !== "sync-fixtures") continue;
    run(
      "INSERT INTO sync_runs(status,started_at,finished_at,added_count,proposals_count,error_text,email_error,created_at) VALUES(?,?,?,?,?,?,?,?)",
      job.status,
      job.started_at,
      job.finished_at,
      job.imported_count,
      job.needs_review_count ?? 0,
      job.message,
      job.last_email_error ?? null,
      job.started_at,
    );
  }
  const renamed = new Map();
  for (const detail of rows.fixtures) {
    const { entry, created_at } = get(
      "SELECT coalesce(home_entry_id,away_entry_id) entry,created_at FROM games WHERE id=?",
      detail.game_id,
    );
    if (renamed.has(entry))
      assert.equal(renamed.get(entry), detail.display_name, "Conflicting names for a single entry");
    else {
      run("UPDATE entries SET name=? WHERE id=?", detail.display_name, entry);
      renamed.set(entry, detail.display_name);
    }
    if (detail.source === "lff" && !get("SELECT 1 FROM game_sources WHERE game_id=?", detail.game_id)) {
      const source =
        get(
          "SELECT id FROM sources WHERE entry_id=? AND type='lff' AND is_enabled=0 AND NOT EXISTS(SELECT 1 FROM source_links WHERE source_id=sources.id)",
          entry,
        )?.id ??
        run("INSERT INTO sources(entry_id,type,created_at) VALUES(?,'lff',?)", entry, created_at)
          .lastInsertRowid;
      run(
        "INSERT INTO game_sources(game_id,source_id,created_at,last_seen_at) VALUES(?,?,?,?)",
        detail.game_id,
        source,
        created_at,
        created_at,
      );
    }
  }
}
