This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploying on cPanel

This app is deployed via cPanel's "Setup Node.js App" (Phusion Passenger), running `next start` as a persistent process — not a static export or serverless functions. Two things need somewhere to live outside the deployed app folder so a redeploy never wipes them:

- **Database** (`TURSO_DATABASE_URL`) — a local SQLite file works fine (no Turso account needed) since the process is long-running. Point it at an absolute path in a sibling folder, e.g. `file:/home/youruser/fk_olaine-data/app.db`; the parent directory is created automatically on startup if missing. Leave `TURSO_AUTH_TOKEN` empty. Back the file up yourself (e.g. a cPanel cron job copying it out on a schedule) — a local file has no built-in replication. See `.env.example` for the full comment.
- **Uploaded photos** (`UPLOADS_DIR`) — same idea: an absolute path outside the app folder, ideally inside `public_html/` so Apache/LiteSpeed can serve the files directly. See `.env.example`.

Set both env vars (plus `SESSION_SECRET`, `ADMIN_PASSWORD`, `CRON_SECRET`, `SITE_URL`, and the `SMTP_*` vars below) in the Node.js App's environment variable UI, then run `npm run db:migrate -- --new-install` once for an empty database.

CloudLinux Node.js Selector keeps dependencies in its virtual environment (`~/nodevenv/repositories/fk_olaine_code/24`) and links them into the application as `node_modules`. Install them from the cPanel terminal with `npm install` in the activated environment: that is what the FK developer uses, and it worked for both sites on 2026-11-23. Do not use `npm ci`, which removes `node_modules` before installing. The **Run NPM Install** button in **Setup Node.js App** hangs on this host and stops the installation; do not use it.

`SITE_URL` should be the real public domain (`https://fkolaine.com`, no trailing slash) — `robots.txt` and `sitemap.xml` build their absolute links from it.

### Building from the hosting terminal

After activating the CloudLinux environment and installing dependencies through Node.js Selector, run `npm run build:hosting`. This uses Webpack, one compiler worker, a 512 MB JavaScript heap cap per compiler process, single-threaded native work, and no Webpack filesystem cache. TypeScript checking and minification remain enabled. This trades some build speed for lower peak memory and disk I/O. The heap cap does not include all native/WASM memory and does not override CloudLinux's total account limit. `BUILD_HEAP_MB=768 npm run build:hosting` adjusts the compiler heap cap if the account has sufficient memory.

The command builds a temporary source copy under `.build-work`, reuses the existing dependency symlink and database, and leaves the live `.next` untouched if compilation fails. Only after a successful build does it replace `.next`, keep the last complete build in `.next.previous`, and touch `tmp/restart.txt` to restart Passenger. Use `npm run build:rollback` to restore that previous build without recompiling. A backup is available only after a successful hosting build has replaced an existing complete build. Builds and rollbacks take an exclusive lock under `.build-work/lock`; its `pid` file identifies the process if a hard kill leaves a stale lock.

The build output is also written to `~/build-<date>-<time>.log` (`BUILD_LOG_DIR` overrides the folder). Next.js can finish with exit code 0 even when a page could not read the database, so the new build is installed only if that log has no error lines (`no such column`, `no such table`, `SQLITE`, `Error`); otherwise the live site is unchanged and the first matching lines are printed. Error lines that turn out to be harmless can be accepted with `BUILD_ALLOW_LOG_ERRORS=1 npm run build:hosting`. The same script is used by AFA Olaine.

The ordinary `npm run build` remains available for local/CI builds; it writes directly to `.next`, so use `build:hosting` on the live host. If rsync is used for deployments, exclude `.next`, `.next.previous`, and `.build-work` so uploads do not erase the active build or its backup. Run database migrations separately when deploying a database package change; build rollback restores compiled code only.

### Updating production

From the cPanel terminal, in the app folder the site runs from:

```bash
source ~/nodevenv/repositories/fk_olaine_code/24/bin/activate
cd ~/repositories/fk_olaine_code
bash scripts/backup-db.sh          # database copy and photo archive with the date and time; prints the restore commands
cat .next/BUILD_ID; echo           # the running build, to compare with afterwards
git status -sb                     # local changes on the server (package-lock.json) must be stashed before the pull
git stash                          # only if git pull refuses because of local changes to tracked files
git pull
```

`build:hosting` and `db:migrate` first run `scripts/check-hosting-env.mjs`: on the host they stop if no environment or another site's environment is active (Node gets the settings of the activated environment, not of the current folder) and print the database they will use. See `docs/hosting.md` for the server layout, the settings and the normal build noise.

Run `npm install` only if `package.json` or `package-lock.json` changed, and run `npm run db:migrate` only if the `@olaine/database` version changed (it needs the production database settings; see "FK database 1.1.0"). Then:

```bash
nohup npm run build:hosting > ~/deploy-fk.out 2>&1 & sleep 2; tail --pid=$! -f ~/deploy-fk.out   # output ends with the build; it stops if another build runs on the account
cat .next/BUILD_ID; echo; ls -l --time-style=long-iso .next/BUILD_ID .next.previous/BUILD_ID
```

Both sites share the account's memory, so two builds at once do not fit: `build:hosting` stops, changing nothing, when another build runs on the account. Running it with `nohup` keeps it going if the terminal page is closed or reloaded (see `docs/hosting.md`). A successful run ends with "Build installed; … Passenger restart requested" and a new `BUILD_ID` with today's time; the previous build stays in `.next.previous` for `npm run build:rollback`. `scripts/backup-db.sh` copies the SQLite file (and any `-journal`, `-wal` or `-shm` file next to it) into `~/fk_olaine-backups` with the date and time in each name, e.g. `app.db.20261112-153045`, and packs the uploaded photos (`public/uploads`) into `uploads.<date-time>.tar.gz` there. It keeps the newest 100 database copies and the newest 10 photo archives (`KEEP_DB_BACKUPS`, `KEEP_UPLOADS_BACKUPS`) and deletes older ones only after the new copies are made. It prints the `TS` value and the commands to restore the database and the photos. Set `DATA_DIR`, `BACKUP_DIR` or `UPLOADS_SRC` if those point elsewhere. To roll the data back, stop the app in **Setup Node.js App**, copy the backup over `app.db` with `cp -p`, and start the app again.


- **Outgoing email** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`) — used for notification emails (e.g. the LFF sync alerting an admin that a game needs review). In cPanel: Email Accounts → pick/create a mailbox (e.g. `info@yourdomain.com`) → "Connect Devices" next to it shows the exact host/port to use (typically `mail.yourdomain.com`, port `465` for SSL or `587` for STARTTLS). `SMTP_USER`/`SMTP_PASSWORD` are that mailbox's full address and password. Leave unset to disable email sending entirely — `src/lib/mailer.ts` just logs a warning and skips it rather than failing whatever triggered the notification.

## FK database 1.1.0

FK pins `@olaine/database` to `@dantol29/database@1.1.0`. Use Node 24 or newer
and a local SQLite file. The main database matches the upstream 1.1.0 schema
exactly. The app uses the shared client and a single SQLite file.
Training sessions use events with the reserved title `Treniņš`. Their
descriptions list coaches by name at the time of scheduling. Opponents,
aliases and photos store club logos. Fixture sync writes to sync_runs.
Player totals count goals in match protocols. Legacy totals and licenses
are omitted. League order belongs to each championship.

Run `npm run db:preflight` against the configured database before deploying.
This rehearses the translation on a disposable snapshot, checks integrity
and foreign keys, validates the schema with the pinned package and prints
row counts. It opens the original read-only.

### Moving an existing FK 0.1.4 site

1. Stop the old app and scheduled writes. Back up the database with
   `bash scripts/backup-db.sh` on the host. Keep the matching old app build.
2. Install the pinned packages. Run `npm run db:migrate` with the correct
   `TURSO_DATABASE_URL=file:...`. The command automatically rehearses legacy upgrades, saves a sibling rollback
   copy and converts the file in one transaction. Use this command for
   subsequent checks too. For a separate upstream verification, run
   `node node_modules/@olaine/database/migrate.mjs` after translation.
3. Run `npm run db:check-references`, build the new site and restart it.
   To roll back, stop all writers, restore the matching SQLite backup and
   old build together. Keep backups outside the web root.

The translator expects one legacy season of women's football. It derives
the season from match dates and identifies FK by the team name or “Olaine”
on exactly one side. Multiple years, ambiguous matches, broken references
and failed round trips abort the transaction. Resolve them on a copy
before deploying. Staff roles and team assignments become staff positions.
Game feeds link through game_sources.

### Admin access and synchronization

When `admin_users` is empty, set a unique temporary `ADMIN_PASSWORD`, sign in
as `admin`, and choose a new password. The placeholder `change-me` is rejected.
Remove the temporary password from the environment after setup. It cannot reset
an existing account. Keep `SESSION_SECRET` configured. Previous shared sessions
must sign in again. Admins can manage accounts and inspect the audit log.
Editors can manage content, competition registrations and synchronization.
Resetting an account password invalidates its sessions and requires a new
password on the next login.

At `/admin/sync`, scheduled current feeds can import new games and scores.
Review time, date and venue changes before applying them. Other feeds use the
manual import preview. Deleting a linked fixture with an external ID suppresses
reimport until an editor restores it. Opponent lineups come from LFF and can be
refreshed on the match sheet. A failed refresh retains the last valid report.

### Installing and deploying

Configure `NODE_AUTH_TOKEN` with a GitHub classic token granting `read:packages`
on your development machine and in the cPanel deployment shell. The committed
`.npmrc` contains only an environment-variable placeholder; never commit a token.
For cPanel, the token must be available to the shell running `npm install`,
not just the running Node application. Run `npm run db:migrate` against the
configured FK Olaine database before building.

### Releasing a database change

Edit the standalone repository, add any required idempotent migration, bump its
package version, commit, and push a matching `vVERSION` tag. GitHub Actions
publishes the private release using its own `GITHUB_TOKEN`.
From FK Olaine, run `npm run db:update-shared -- VERSION` to install that exact
release, then commit the manifest and lockfile.
Review translation and schema checks before changing versions.
