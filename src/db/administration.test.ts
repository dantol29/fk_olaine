import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as s from "@olaine/database/schema";
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
test("native accounts, competition registrations, alias resolution and reviewed LFF changes", async () => {
  const directory = mkdtempSync(join(tmpdir(), "fk-admin-"));
  const env = { ...process.env },
    fetch = global.fetch;
  process.env.TURSO_DATABASE_URL = "file:" + join(directory, "trial.db");
  process.env.ADMIN_PASSWORD = "temporary-test-password";
  try {
    execFileSync(process.execPath, ["scripts/database/migrate.mjs", "--new-install"]);
    const { db } = await import("./client");
    try {
      const { authenticate, changePassword, manageAccount } = await import("./accounts");
      const { saveTeam, savePlayer } = await import("./people");
      const { saveFeed, importGames, removeGame } = await import("./competitions");
      const { editDirectory } = await import("./directories");
      const { changeRegistration } = await import("./entries");
      const { proposeSchedule, decideProposal, refreshReport, withRun } = await import("./sync");
      const { games } = await import("./queries");
      const account = await authenticate("admin", process.env.ADMIN_PASSWORD);
      assert.ok(account?.mustChangePassword);
      const { id } = account;
      const owner = await changePassword(
        id,
        account.sessionVersion,
        process.env.ADMIN_PASSWORD,
        "rotated-test-password",
      );
      assert.equal(owner.sessionVersion, account.sessionVersion + 1);
      assert.equal(await authenticate("admin", process.env.ADMIN_PASSWORD), null);
      const editor = { login: "writer", displayName: "Writer", role: "editor" };
      await manageAccount(id, 0, form({ ...editor, password: "new-test-password" }));
      const writer = await authenticate("writer", "new-test-password");
      assert.ok(writer);
      await manageAccount(id, writer.id, form(editor));
      assert.equal(await authenticate("writer", "new-test-password"), null);
      const teamId = await saveTeam("U16", 1, true, undefined, undefined, id);
      const player = await savePlayer({ name: "Test", birthdate: "2011-01-02" }, [teamId]);
      const source = await saveFeed({
        teamId,
        label: "League",
        logoUrl: null,
        url: "https://lff.lv/test",
        displayOrder: 1,
        standingsUrl: null,
        topScorersUrl: null,
      });
      const [{ entryId }] = await db.select().from(s.sources);
      await changeRegistration(id, entryId, "copy", form({}));
      await changeRegistration(id, entryId, "save", form({ player: String(player), number: "8" }));
      await changeRegistration(id, entryId, "copy", form({}));
      assert.deepEqual(
        (await db.select().from(s.entryRosters)).map((r) => r.number),
        [8],
      );
      await editDirectory(id, "venue", 0, false, form({ name: "Stadium", aliases: "Ground" }));
      const fixture = {
        teamId,
        leagueSourceId: source,
        homeTeam: "FK Olaine",
        awayTeam: "Riga",
        date: "2026-03-01",
        startTime: "10:00",
        endTime: "11:30",
        location: "Ground",
        source: "lff" as const,
        league: "League",
        externalId: "124",
        protocolUrl: "https://lff.lv/speles/test-124/",
      };
      assert.equal(await importGames([fixture, fixture], id), 1);
      const [game] = await db.select().from(games);
      assert.equal(game.location, "Stadium");
      assert.equal(await proposeSchedule(source, game.id, game, { ...game, location: "Ground" }), false);
      const next = { ...game, startTime: "12:00" };
      await proposeSchedule(source, game.id, game, next);
      await proposeSchedule(source, game.id, game, next);
      const proposals = await db.select().from(s.syncProposals);
      assert.equal(proposals.length, 1);
      const p = proposals[0];
      await assert.rejects(decideProposal(id, p.id, true, "{}"));
      assert.equal(await decideProposal(id, p.id, true, p.afterJson!), "applied");
      assert.equal((await db.select().from(s.games))[0].endTime, "13:30");
      await proposeSchedule(source, game.id, game, next);
      const stale = (await db.select().from(s.syncProposals)).find((r) => r.status === "open")!;
      assert.equal(await decideProposal(id, stale.id, true, stale.afterJson!), "outdated");
      const [link] = await db.select().from(s.gameSources);
      const html = (name: string) =>
        new Response(
          '<html><table class="teams"><tr class="clubs"><th></th><th>FK Olaine</th><th></th><th></th><th>' +
            name +
            '</th></tr><tr class="firstteam"><td></td><td></td><td></td><td>12</td><td>Test Player</td></tr></table></html>' +
            " ".repeat(500),
          { headers: { "content-type": "text/html" } },
        );
      global.fetch = async () => html("Riga");
      await withRun((run) => refreshReport(link.id, run, id));
      global.fetch = async () => html("Wrong");
      await assert.rejects(withRun((run) => refreshReport(link.id, run, id)));
      assert.match((await db.select().from(s.opponentProtocols))[0].data!, /Test Player/);
      await removeGame(game.id, id);
      assert.equal(await importGames([fixture]), 0);
      assert.doesNotMatch(JSON.stringify(await db.select().from(s.auditLog)), /test-password|scrypt-v1/);
    } finally {
      db.$client.close();
    }
  } finally {
    process.env = env;
    global.fetch = fetch;
    rmSync(directory, { recursive: true, force: true });
  }
});
