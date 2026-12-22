const now = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
const photo = (value) => `(SELECT id FROM photos WHERE url=${value})`;
const url = (id) => `(SELECT url FROM photos WHERE id=${id})`;
const ensurePhoto = (value) => `INSERT INTO photos(url,created_at)
  SELECT ${value},${now} WHERE nullif(${value},'') IS NOT NULL ON CONFLICT(url) DO NOTHING;`;
const venue = "(SELECT id FROM venues WHERE name=new.location)";
const ensureVenue = `INSERT INTO venues(name,created_at) VALUES(new.location,${now}) ON CONFLICT(name) DO NOTHING;`;
const location = "(SELECT name FROM venues WHERE id=b.venue_id) location";
const season = "(SELECT current_season_id FROM sports WHERE id=1)";

// These temporary targets let the importer verify each translated field
// inside the migration transaction. No views or triggers remain after commit.
function view(db, name, select, insert) {
  db.exec(`CREATE TEMP VIEW fk_${name} AS SELECT ${select};
    CREATE TEMP TRIGGER import_${name} INSTEAD OF INSERT ON fk_${name} BEGIN ${insert} END;`);
}

function entity(
  db,
  name,
  {
    table = name,
    fields,
    select,
    mapped = {},
    defaults = {},
    before = "",
    after = "",

    from = "",
  },
) {
  const columns = fields.split(" ");
  const values = { ...Object.fromEntries(columns.map((k) => [k, "new." + k])), ...mapped };
  const insert = { id: "new.id", ...values, ...defaults };
  const id = `coalesce(new.id,(SELECT max(id) FROM ${table}))`;
  view(
    db,
    name,
    `b.id,${columns.map((k) => "b." + k).join(",")},${select} FROM ${table} b ${from}`,
    `${before} INSERT INTO ${table}(${Object.keys(insert)}) VALUES(${Object.values(insert)}); ${after.replaceAll("$id", id)}`,
  );
}

function people(db) {
  entity(db, "teams", {
    fields: "name sort created_at",
    select: `${url("b.group_photo_id")} group_photo_url,coalesce(b.id=s.main_team_id,0) is_main`,
    from: "JOIN sports s ON s.id=b.sport_id",
    before: ensurePhoto("new.group_photo_url"),
    mapped: { group_photo_id: photo("new.group_photo_url") },
    defaults: { sport_id: 1, gender: "'female'" },
    after: `UPDATE sports SET main_team_id=CASE WHEN new.is_main THEN $id WHEN main_team_id=$id THEN NULL ELSE main_team_id END WHERE id=1;`,
  });
  const person = {
    defaults: { status: "'active'", is_visible: 1 },
    mapped: { photo_id: photo("new.photo_url") },
    before: ensurePhoto("new.photo_url"),
    select: url("b.photo_id") + " photo_url",
  };
  entity(db, "players", {
    ...person,
    fields: "name birthdate nationality number position created_at",
  });
  view(
    db,
    "player_teams",
    `r.player_id,r.team_id,r.number,r.position,${url("r.photo_id")} photo_url FROM team_rosters r
      WHERE r.season_id=${season} AND r.has_left=0`,
    `INSERT INTO team_rosters(player_id,team_id,season_id,created_at) VALUES(new.player_id,new.team_id,${season},${now})
       ON CONFLICT(player_id,team_id,season_id) DO UPDATE SET has_left=0;
`,
  );
  entity(db, "coaches", {
    ...person,
    table: "staff",
    fields: "name created_at",
    select: person.select + ",r.name position",
    from: "JOIN staff_positions c ON c.staff_id=b.id AND c.team_id IS NULL JOIN staff_roles r ON r.id=c.role_id",
    before:
      person.before +
      `INSERT INTO staff_roles(name,created_at) VALUES(new.position,${now}) ON CONFLICT(name) DO NOTHING;`,
    after: `INSERT INTO staff_positions(staff_id,role_id,created_at)
      VALUES($id,(SELECT id FROM staff_roles WHERE name=new.position),${now});`,
  });
  view(
    db,
    "coach_teams",
    "staff_id coach_id,team_id FROM staff_positions WHERE team_id IS NOT NULL",
    `INSERT INTO staff_positions(staff_id,role_id,team_id,created_at)
      VALUES(new.coach_id,(SELECT role_id FROM staff_positions WHERE staff_id=new.coach_id AND team_id IS NULL),new.team_id,${now});`,
  );
}

function gallery(kind, field) {
  const table = kind + "_photos";
  const key = kind + "_id";
  const home = kind === "home";
  const list = `json_each('[' || replace(json_quote(coalesce(new.${field},'')), '\\n', '","') || ']')`;
  return {
    select: `(SELECT group_concat(url,char(10)) FROM (SELECT p.url FROM ${table} g JOIN photos p ON p.id=g.photo_id
      ${home ? "" : "WHERE g." + key + "=b.id"} ORDER BY g.position)) ${field}`,
    after: `DELETE FROM ${table} ${home ? "" : "WHERE " + key + "=$id"};
      INSERT INTO photos(url,created_at) SELECT trim(value),${now} FROM ${list} WHERE trim(value)<>'' ON CONFLICT(url) DO NOTHING;
      INSERT INTO ${table}(${home ? "" : key + ","}photo_id,position,created_at)
      SELECT ${home ? "" : "$id,"}p.id,j.key,${now} FROM ${list} j JOIN photos p ON p.url=trim(j.value);`,
  };
}

function content(db) {
  const events = gallery("event", "gallery"),
    articles = gallery("article", "highlights"),
    slides = gallery("home", "sakumlapas_atteli");
  const cover = {
    before: ensurePhoto("new.image"),
    mapped: { photo_id: photo("new.image") },
    select: url("b.photo_id") + " image",
  };
  entity(db, "events", {
    fields: "title date start_time end_date end_time notes description created_at",
    before: cover.before + ensureVenue,
    mapped: { ...cover.mapped, venue_id: venue },
    select: [location, cover.select, events.select].join(","),
    after: events.after,
  });
  entity(db, "articles", {
    fields: "slug title excerpt date category body created_at",
    before: cover.before,
    mapped: { ...cover.mapped, author_staff_id: "new.author_coach_id" },
    select: `${cover.select},${articles.select},b.author_staff_id author_coach_id,
      (SELECT team_id FROM article_teams WHERE article_id=b.id ORDER BY team_id LIMIT 1) team_id`,
    after:
      articles.after +
      `DELETE FROM article_teams WHERE article_id=$id;
      INSERT INTO article_teams SELECT $id,new.team_id WHERE new.team_id IS NOT NULL;`,
  });
  entity(db, "partners", {
    fields: "name size needs_white website_url created_at",
    before: `INSERT INTO photos(url,width,height,created_at) VALUES(new.logo_url,new.logo_width,new.logo_height,${now})
       ON CONFLICT(url) DO UPDATE SET width=excluded.width,height=excluded.height;`,
    mapped: { photo_id: photo("new.logo_url") },
    select: "p.url logo_url,p.width logo_width,p.height logo_height",
    from: "JOIN photos p ON p.id=b.photo_id",
  });
  entity(db, "site_settings", {
    ...slides,
    fields:
      "legal_name legal_address reg_nr bank_name bank_account bank_code stadium_address phone email header_tv_name header_tv_url header_join_name header_join_url header_federation_name header_federation_url updated_at",
  });
  entity(db, "club_pages", {
    fields: "title slug description body display_order is_published created_at updated_at",
    mapped: { layout: "coalesce(json_extract(new.images,'$.layout'),'gallery')" },
    select: `json_object('version',1,'layout',b.layout,'actions',
      (SELECT json_group_array(json_object('label',label,'href',href,'style',style,'newTab',json(iif(new_tab,'true','false'))))
       FROM (SELECT * FROM club_page_actions WHERE club_page_id=b.id ORDER BY position)),
      'photos',(SELECT json_group_array(json_object('src',url,'alt',alt,'caption',caption))
       FROM (SELECT p.url,g.alt,g.caption FROM club_page_photos g JOIN photos p ON p.id=g.photo_id WHERE club_page_id=b.id ORDER BY position))) images`,
    after: `DELETE FROM club_page_actions WHERE club_page_id=$id;
      DELETE FROM club_page_photos WHERE club_page_id=$id;
      INSERT INTO club_page_actions(club_page_id,label,href,style,new_tab,position,created_at)
        SELECT $id,value->>'label',value->>'href',value->>'style',value->>'newTab',key,${now} FROM json_each(new.images,'$.actions');
      INSERT INTO photos(url,created_at) SELECT value->>'src',${now} FROM json_each(new.images,'$.photos') WHERE true ON CONFLICT(url) DO NOTHING;
      INSERT INTO club_page_photos(club_page_id,photo_id,alt,caption,position,created_at)
        SELECT $id,p.id,value->>'alt',value->>'caption',key,${now} FROM json_each(new.images,'$.photos') JOIN photos p ON p.url=(value->>'src');`,
  });
}

function competitions(db) {
  // A feed is configured before the first fixture arrives. Its entry uses the
  // FK team name. The match sheet keeps the exact name reported by the feed.
  const teamName = "(SELECT name FROM teams WHERE id=new.team_id)";
  const championship = (label) =>
    `(SELECT id FROM championships WHERE season_id=${season} AND name=${label})`;
  const entry = (label) => `(SELECT e.id FROM entries e JOIN entry_teams t ON t.entry_id=e.id
    WHERE e.championship_id=${championship(label)} AND t.team_id=new.team_id ORDER BY e.id LIMIT 1)`;
  const ensureEntry = (label) => `
    INSERT INTO championships(season_id,name,created_at) VALUES(${season},${label},${now})
      ON CONFLICT(season_id,name) DO NOTHING;
    INSERT INTO entries(championship_id,name,created_at)
      SELECT ${championship(label)},${teamName},${now} WHERE ${entry(label)} IS NULL;
    INSERT INTO entry_teams SELECT id,new.team_id FROM entries
      WHERE championship_id=${championship(label)} AND name=${teamName} AND ${entry(label)} IS NULL;`;
  const links = ["url", "standings_url", "top_scorers_url"];
  entity(db, "league_sources", {
    table: "sources",
    fields: "created_at",
    select: `t.team_id,c.name label,${url("c.logo_photo_id")} logo_url,c.sort_order display_order,
      ${links.map((k) => `(SELECT url FROM source_links WHERE source_id=b.id AND name='${k}') ${k}`)}`,
    from: `JOIN entries e ON e.id=b.entry_id JOIN championships c ON c.id=e.championship_id
      JOIN entry_teams t ON t.entry_id=e.id`,
    before: ensurePhoto("new.logo_url") + ensureEntry("new.label"),
    mapped: { entry_id: entry("new.label") },
    defaults: { type: "'lff'", is_enabled: 1, is_scheduled: 1 },
    after: `UPDATE championships SET sort_order=new.display_order,logo_photo_id=${photo("new.logo_url")} WHERE id=${championship("new.label")};
      DELETE FROM source_links WHERE source_id=$id;
      ${links
        .map(
          (k) => `INSERT INTO source_links(source_id,name,url,created_at)
        SELECT $id,'${k}',new.${k},${now} WHERE new.${k} IS NOT NULL;`,
        )
        .join("\n")}`,
  });
  const home =
    "coalesce(new.our_side='home',new.home_team LIKE '%olaine%' OR new.home_team=" + teamName + ")";
  const away =
    "coalesce(new.our_side='away',new.away_team LIKE '%olaine%' OR new.away_team=" + teamName + ")";
  const opponentName = `iif(${home},new.away_team,new.home_team)`;
  const opponent = `(SELECT id FROM opponents WHERE sport_id=1 AND name=${opponentName})`;
  const label = "coalesce(new.league,'Draudzības spēles')";
  const ourEntry = `coalesce((SELECT entry_id FROM sources WHERE id=new.league_source_id),${entry(label)})`;
  entity(db, "games", {
    fields: "date start_time end_time home_score away_score notes created_at",
    select: `t.team_id,iif(b.home_entry_id IS NULL,'away','home') our_side,coalesce(h.name,m.display_name) home_team,coalesce(a.name,m.display_name) away_team,
      ${location},m.source,m.league,gs.source_id league_source_id`,
    from: `JOIN entry_teams t ON t.entry_id=coalesce(b.home_entry_id,b.away_entry_id)
      JOIN import_fixtures m ON m.game_id=b.id LEFT JOIN opponents h ON h.id=b.home_opponent_id
      LEFT JOIN opponents a ON a.id=b.away_opponent_id LEFT JOIN game_sources gs ON gs.game_id=b.id`,
    before: `SELECT CASE WHEN ${home}=${away} THEN raise(ABORT,'Cannot identify the FK side of this fixture') END;
      SELECT CASE WHEN new.league_source_id IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM fk_league_sources WHERE id=new.league_source_id AND team_id=new.team_id)
        THEN raise(ABORT,'Invalid league source for team') END;
      ${ensureVenue}${ensureEntry(label)}
      INSERT INTO opponents(sport_id,name,created_at) VALUES(1,${opponentName},${now}) ON CONFLICT(sport_id,name) DO NOTHING;`,
    mapped: {
      venue_id: venue,
      home_entry_id: `iif(${home},${ourEntry},NULL)`,
      away_entry_id: `iif(${away},${ourEntry},NULL)`,
      home_opponent_id: `iif(${away},${opponent},NULL)`,
      away_opponent_id: `iif(${home},${opponent},NULL)`,
    },
    after: `INSERT INTO import_fixtures VALUES($id,iif(${home},new.home_team,new.away_team),new.source,new.league)
       ON CONFLICT(game_id) DO UPDATE SET display_name=excluded.display_name,source=excluded.source,league=excluded.league;
      DELETE FROM game_sources WHERE game_id=$id AND source_id IS NOT new.league_source_id;
      INSERT INTO game_sources(game_id,source_id,last_seen_at,created_at)
        SELECT $id,new.league_source_id,${now},${now} WHERE new.league_source_id IS NOT NULL
        ON CONFLICT(game_id,source_id) DO UPDATE SET last_seen_at=excluded.last_seen_at;`,
  });
}

export function installImporters(db) {
  people(db);
  content(db);
  competitions(db);
}
