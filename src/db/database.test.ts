import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDatabase } from "@olaine/database/client";

test("the upstream migrator accepts FK data and native edits stay linked", async () => {
  const directory = mkdtempSync(join(tmpdir(), "fk-110-"));
  const url = "file:" + join(directory, "test.db");
  const previous = process.env.TURSO_DATABASE_URL;
  process.env.TURSO_DATABASE_URL = url;
  try {
    execFileSync(process.execPath, ["scripts/database/migrate.mjs", "--new-install"]);
    const { db } = await import("./client");
    const shared = createDatabase({ url });
    try {
      const { saveTeam, savePlayer, saveCoach } = await import("./people");
      const { saveFeed, saveGame, removeFeed } = await import("./competitions");
      const { saveEvent, saveArticle, savePage, savePartner } = await import("./content");
      const { roster, listEvents, news, games, clubPages, partners } = await import("./queries");
      const { saveLogo, listLogos, clearLogo } = await import("./logos");
      await saveLogo(["Riga", "Riga FC"], "/riga.png");
      const [club] = await listLogos();
      assert.deepEqual(
        club.names.map((n) => n.name),
        ["Riga", "Riga FC"],
      );
      await clearLogo(club.id);
      assert.equal((await listLogos()).length, 0);
      assert.ok(await shared.query.opponents.findFirst());
      const teamId = await saveTeam("U16", 1, true);
      const player = { name: "Player", birthdate: "2011-01-02" };
      const playerId = await savePlayer(player, [teamId]);
      await savePlayer(player, [teamId], playerId);
      const authorCoachId = await saveCoach({ name: "Coach", position: "Trainer" }, [teamId]);
      const time = { date: "2026-03-01", startTime: "10:00", endTime: "11:00", location: "Stadium" };
      const event = { ...time, title: "Test", image: null, gallery: "/a.jpg\n/b.jpg" };
      const { id } = await db.transaction((tx) => saveEvent(tx, event));
      assert.equal((await shared.query.eventPhotos.findMany()).length, 2);
      await db.transaction((tx) => saveEvent(tx, { ...event, gallery: "/b.jpg" }, id));
      assert.equal((await listEvents())[0].gallery, "/b.jpg");
      await saveArticle(
        {
          teamId,
          authorCoachId,
          title: "News",
          category: "Klubs",
          body: "Body",
          excerpt: "Text",
          date: time.date,
          image: "/a.jpg",
          highlights: "/b.jpg",
        },
        { slug: "news" },
      );
      const [article] = await news();
      assert.equal(article.authorCoach?.name, "Coach");
      assert.equal(article.team?.id, teamId);
      await savePage({
        slug: "page",
        title: "Page",
        description: "",
        body: "",
        images: "/a.jpg",
        updatedAt: Date.now(),
      });
      assert.equal(JSON.parse((await db.select().from(clubPages))[0].images).photos[0].src, "/a.jpg");
      await savePartner({ name: "Partner", logoUrl: "/logo.jpg", logoWidth: 8, logoHeight: 4 });
      assert.equal((await db.select().from(partners))[0].logoWidth, 8);
      const leagueSourceId = await saveFeed({
        teamId,
        label: "League",
        logoUrl: null,
        url: "https://example.org",
        displayOrder: 1,
        standingsUrl: null,
        topScorersUrl: null,
      });
      const fixture = {
        ...time,
        teamId,
        leagueSourceId,
        league: "League",
        homeTeam: "AFA Olaine",
        awayTeam: "FK Olaine",
        ourSide: "away" as const,
      };
      const gameId = await saveGame(fixture);
      await saveGame({ ...fixture, homeScore: 0, awayScore: 1 }, gameId);
      const { fixtureFields } = await import("./public-fixtures");
      const { leagueSources } = await import("./queries");
      const { eq } = await import("drizzle-orm");
      const [calendar] = await db
        .select({ ...fixtureFields, feed: leagueSources.label })
        .from(games)
        .leftJoin(leagueSources, eq(games.leagueSourceId, leagueSources.id));
      assert.equal(calendar.feed, "League");
      assert.equal(calendar.currentSeason, 1);
      const [card] = await db.select().from(games);
      assert.equal(card.awayTeam, fixture.awayTeam);
      assert.equal(card.leagueSourceId, leagueSourceId);
      const match = await shared.query.games.findFirst();
      assert.ok(match?.awayEntryId);
      assert.equal(match.awayScore, 1);
      const { changeProtocol } = await import("./protocol");
      const result = new FormData();
      result.set("status", "normal");
      result.set("homeScore", "1");
      await assert.rejects(changeProtocol(gameId, "result", 0, result));
      result.set("awayScore", "3");
      result.set("attendance", "42");
      await changeProtocol(gameId, "result", 0, result);
      const eventData = new FormData();
      eventData.set("side", "away");
      eventData.set("kind", "goal");
      eventData.set("minute", "23");
      eventData.set("playerId", String(playerId));
      await changeProtocol(gameId, "event", 0, eventData);
      await changeProtocol(gameId, "lineup", 0, eventData);
      assert.equal((await shared.query.gameEvents.findFirst())?.minute, 23);
      assert.equal((await shared.query.gameLineups.findFirst())?.side, "away");
      assert.equal((await shared.query.games.findFirst())?.awayScore, 3);
      eventData.set("side", "home");
      await assert.rejects(changeProtocol(gameId, "event", 0, eventData));
      const { createSeason, activateSeason } = await import("./seasons");
      const next = await createSeason(1, "New season", true);
      assert.equal((await roster()).memberships[0].goals, 1);
      await activateSeason(next);
      assert.equal((await roster()).memberships[0].goals, 0);
      const futsal = await createSeason(0, "Futsal season", false, "Telpu futbols");
      const futsalTeam = await saveTeam("U16", 1, true, undefined, { sportId: 2, gender: "mixed" });
      await savePlayer({ ...player, isVisible: false, adminNote: "Private" }, [teamId, futsalTeam], playerId);
      assert.equal((await roster()).players.length, 0);
      const all = await roster(true);
      assert.equal(all.memberships.find((m) => m.teamId === futsalTeam)?.seasonId, futsal);
      assert.equal("adminNote" in all.players[0], false);
      await activateSeason(1);
      assert.equal((await roster(true)).memberships.find((m) => m.teamId === teamId)?.goals, 1);
      const { publicProtocol } = await import("./public-protocol");
      const { publicClubs, publicTrainings } = await import("./queries");
      const { saveTraining } = await import("../lib/training-store");
      const labels = (await publicClubs()).map((t) => t.name);
      assert.equal(new Set(labels).size, 2);
      const staffForm = new FormData();
      staffForm.set("staffId", String(authorCoachId));
      await changeProtocol(gameId, "staff", 0, staffForm);
      await saveTraining(db, {
        ...time,
        notes: null,
        coachIds: [authorCoachId],
        teamIds: [teamId, futsalTeam],
      });
      assert.equal((await publicTrainings())[0].trainingCoaches.length, 1);
      await db.$client.execute("UPDATE staff SET is_visible=0");
      assert.equal((await roster()).coaches.length, 0);
      assert.equal((await roster(true)).coaches.length, 1);
      assert.equal((await publicTrainings())[0].trainingCoaches.length, 0);
      const published = await publicProtocol(gameId);
      assert.equal(published?.lineup.length, 0);
      assert.equal(published?.events[0].name, null);
      assert.equal(published?.personnel.length, 0);
      await db.$client.execute("UPDATE championships SET is_scoreless=1");
      assert.equal((await publicProtocol(gameId))?.events.length, 0);
      assert.equal((await roster(true)).memberships.find((m) => m.teamId === teamId)?.goals, 0);
      await db.$client.execute("UPDATE teams SET is_active=0");
      assert.equal((await publicClubs()).length, 0);
      assert.equal((await publicTrainings()).length, 0);
      assert.equal(await publicProtocol(gameId), null);
      await removeFeed(leagueSourceId);
      assert.equal((await db.select().from(games))[0].leagueSourceId, null);
      assert.equal((await shared.$client.execute("PRAGMA foreign_key_check")).rows.length, 0);
      execFileSync(process.execPath, ["node_modules/@olaine/database/migrate.mjs"]);
      execFileSync(process.execPath, ["scripts/database/migrate.mjs"]);
    } finally {
      db.$client.close();
      shared.$client.close();
    }
  } finally {
    if (previous === undefined) delete process.env.TURSO_DATABASE_URL;
    else process.env.TURSO_DATABASE_URL = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
