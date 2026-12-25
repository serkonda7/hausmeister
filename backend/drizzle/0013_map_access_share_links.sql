CREATE TABLE `share_links` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`item_id` text,
	`site_id` text,
	`show_details` integer DEFAULT false NOT NULL,
	`password_hash` text,
	`expires_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "share_links_target" CHECK((item_id is null) <> (site_id is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `share_links_token_hash_unique` ON `share_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `share_links_item_idx` ON `share_links` (`item_id`);--> statement-breakpoint
CREATE INDEX `share_links_site_idx` ON `share_links` (`site_id`);--> statement-breakpoint
-- Hand-written: ADD COLUMN instead of the generated table rebuilds. Members and admins keep the map they had; guests keep seeing only what is shared with them.
ALTER TABLE `users` ADD `map_access` text DEFAULT 'none' NOT NULL CONSTRAINT "users_map_access" CHECK(map_access IN ('none','read','write'));--> statement-breakpoint
ALTER TABLE `invites` ADD `map_access` text DEFAULT 'none' NOT NULL CONSTRAINT "invites_map_access" CHECK(map_access IN ('none','read','write'));--> statement-breakpoint
UPDATE `users` SET `map_access` = 'write' WHERE `role` IN ('admin','member');--> statement-breakpoint
UPDATE `invites` SET `map_access` = 'write' WHERE `role` IN ('admin','member');
