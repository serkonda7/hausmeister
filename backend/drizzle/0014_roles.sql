CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`items_access` text NOT NULL,
	`map_access` text NOT NULL,
	`types_access` text NOT NULL,
	`may_lend` integer NOT NULL,
	`may_manage_tags` integer NOT NULL,
	`may_share_links` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "roles_items_access" CHECK(items_access IN ('none','read','write')),
	CONSTRAINT "roles_map_access" CHECK(map_access IN ('none','read','write')),
	CONSTRAINT "roles_types_access" CHECK(types_access IN ('none','own','all'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_unique` ON `roles` (`name`);--> statement-breakpoint
-- Hand-written from here to the first table rebuild: the roles that used to be fixed, with the rights they had (the app gives `admin` every right by itself).
INSERT INTO `roles` (`id`, `name`, `description`, `items_access`, `map_access`, `types_access`, `may_lend`, `may_manage_tags`, `may_share_links`, `created_at`, `updated_at`) VALUES
	('admin', 'Administrator', NULL, 'write', 'write', 'all', 1, 1, 1, unixepoch() * 1000, unixepoch() * 1000),
	('member', 'Mitglied', NULL, 'write', 'write', 'own', 1, 0, 1, unixepoch() * 1000, unixepoch() * 1000),
	('guest', 'Gast', NULL, 'none', 'none', 'none', 0, 0, 0, unixepoch() * 1000, unixepoch() * 1000);
--> statement-breakpoint
-- The map right was set per user: whoever had another one than their role usually gets keeps it through a role of its own.
INSERT INTO `roles` (`id`, `name`, `description`, `items_access`, `map_access`, `types_access`, `may_lend`, `may_manage_tags`, `may_share_links`, `created_at`, `updated_at`)
SELECT r.`id` || '-map-' || x.`map_access`, r.`name` || CASE x.`map_access` WHEN 'none' THEN ' ohne Karte' WHEN 'read' THEN ', Karte lesen' ELSE ', Karte schreiben' END, NULL, r.`items_access`, x.`map_access`, r.`types_access`, r.`may_lend`, r.`may_manage_tags`, CASE WHEN x.`map_access` = 'write' THEN 1 ELSE r.`may_share_links` END, r.`created_at`, r.`updated_at`
FROM (SELECT `role`, `map_access` FROM `users` UNION SELECT `role`, `map_access` FROM `invites`) x JOIN `roles` r ON r.`id` = x.`role`
WHERE r.`id` <> 'admin' AND r.`map_access` <> x.`map_access`;
--> statement-breakpoint
-- Table rebuilds: openDatabase turns foreign_keys off before the migration transaction, so dropping `users` deletes nothing else.
CREATE TABLE `__new_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`accepted_at` integer,
	`accepted_by` text,
	FOREIGN KEY (`role`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`accepted_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_invites`("id", "role", "token_hash", "expires_at", "created_by", "created_at", "accepted_at", "accepted_by") SELECT "id", CASE WHEN `invites`."role" <> 'admin' AND `invites`."map_access" <> (SELECT r."map_access" FROM `roles` r WHERE r."id" = `invites`."role") THEN `invites`."role" || '-map-' || `invites`."map_access" ELSE `invites`."role" END, "token_hash", "expires_at", "created_by", "created_at", "accepted_at", "accepted_by" FROM `invites`;--> statement-breakpoint
DROP TABLE `invites`;--> statement-breakpoint
ALTER TABLE `__new_invites` RENAME TO `invites`;--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_username` text,
	`display_name` text NOT NULL,
	`auth_email` text NOT NULL,
	`email` text,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`role` text NOT NULL,
	`locale` text DEFAULT 'de-DE' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`disabled_at` integer,
	FOREIGN KEY (`role`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_users`("id", "username", "display_username", "display_name", "auth_email", "email", "email_verified", "image", "role", "locale", "created_at", "updated_at", "disabled_at") SELECT "id", "username", "display_username", "display_name", "auth_email", "email", "email_verified", "image", CASE WHEN `users`."role" <> 'admin' AND `users`."map_access" <> (SELECT r."map_access" FROM `roles` r WHERE r."id" = `users`."role") THEN `users`."role" || '-map-' || `users`."map_access" ELSE `users`."role" END, "locale", "created_at", "updated_at", "disabled_at" FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_auth_email_unique` ON `users` (`auth_email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_role_idx` ON `users` (`role`);