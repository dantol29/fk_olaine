CREATE TABLE `coach_teams` (
	`coach_id` integer NOT NULL,
	`team_id` integer NOT NULL,
	PRIMARY KEY(`coach_id`, `team_id`),
	FOREIGN KEY (`coach_id`) REFERENCES `coaches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `coaches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`position` text NOT NULL,
	`license` text NOT NULL,
	`authority` text NOT NULL,
	`photo_url` text,
	`created_at` integer NOT NULL
);
CREATE TABLE `games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`team_id` integer NOT NULL,
	`home_team` text NOT NULL,
	`away_team` text NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`location` text NOT NULL,
	`notes` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`league` text,
	`created_at` integer NOT NULL, home_score INTEGER, away_score INTEGER, league_source_id INTEGER REFERENCES league_sources(id) ON DELETE SET NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `league_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`team_id` integer NOT NULL,
	`label` text NOT NULL,
	`url` text NOT NULL,
	`created_at` integer NOT NULL, `standings_url` text, `display_order` integer DEFAULT 0 NOT NULL, `top_scorers_url` text, logo_url TEXT, is_main_league INTEGER NOT NULL DEFAULT 0,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `player_teams` (
	`player_id` integer NOT NULL,
	`team_id` integer NOT NULL, `goals` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`player_id`, `team_id`),
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `players` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`birthdate` text NOT NULL,
	`photo_url` text,
	`created_at` integer NOT NULL
, `number` integer, position TEXT, nationality TEXT NOT NULL DEFAULT 'LV');
CREATE TABLE `teams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
, is_main INTEGER NOT NULL DEFAULT 0, group_photo_url TEXT, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE `club_logos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`logo_url` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE TABLE `club_logo_names` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`club_logo_id` integer NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`club_logo_id`) REFERENCES `club_logos`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `articles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`team_id` integer,
	`image` text NOT NULL,
	`body` text NOT NULL,
	`highlights` text,
	`created_at` integer NOT NULL, "author_coach_id" integer REFERENCES coaches(id) ON DELETE set null ON UPDATE no action,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE set null
);
CREATE TABLE `site_settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`legal_name` text NOT NULL,
	`legal_address` text NOT NULL,
	`reg_nr` text NOT NULL,
	`bank_name` text NOT NULL,
	`bank_account` text NOT NULL,
	`bank_code` text NOT NULL,
	`stadium_address` text NOT NULL,
	`phone` text NOT NULL,
	`email` text NOT NULL,
	`updated_at` integer NOT NULL
, header_tv_name TEXT NOT NULL DEFAULT 'FKOLAINE TV', header_tv_url TEXT NOT NULL DEFAULT 'https://www.youtube.com/c/avanakeks/videos', header_join_name TEXT NOT NULL DEFAULT 'Pievienojies', header_join_url TEXT NOT NULL DEFAULT '#pievienojies', header_federation_name TEXT NOT NULL DEFAULT 'Federācija', header_federation_url TEXT NOT NULL DEFAULT 'https://lff.lv/', sakumlapas_atteli TEXT);
CREATE TABLE `partners` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`logo_url` text NOT NULL,
	`logo_width` integer NOT NULL,
	`logo_height` integer NOT NULL,
	`size` text DEFAULT 'lg' NOT NULL,
	`needs_white` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
, `website_url` text);
CREATE TABLE `training_coaches` (
	`training_id` integer NOT NULL,
	`coach_id` integer NOT NULL,
	PRIMARY KEY(`training_id`, `coach_id`),
	FOREIGN KEY (`training_id`) REFERENCES `trainings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`coach_id`) REFERENCES `coaches`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `poll_options` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`poll_id` integer NOT NULL,
	`label` text NOT NULL,
	`votes` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`poll_id`) REFERENCES `polls`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `polls` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE TABLE `cron_job_statuses` (
	`job` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`last_success_at` integer,
	`imported_count` integer DEFAULT 0 NOT NULL,
	`message` text
, `needs_review_count` integer DEFAULT 0 NOT NULL, `last_email_error` text);
CREATE TABLE `club_pages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`description` text NOT NULL,
	`body` text NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL,
	`is_published` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
, `images` text);
CREATE TABLE admin_login_limits (key TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE "trainings" (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`location` text NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL
);
CREATE TABLE training_teams (
      training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      PRIMARY KEY (training_id, team_id)
    );
CREATE TABLE training_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );
CREATE TABLE event_teams (
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      PRIMARY KEY (event_id, team_id)
    );
CREATE TABLE "events" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_date TEXT,
        end_time TEXT NOT NULL,
        location TEXT NOT NULL,
        notes TEXT,
        description TEXT,
        image TEXT,
        gallery TEXT,
        created_at INTEGER NOT NULL
      );
