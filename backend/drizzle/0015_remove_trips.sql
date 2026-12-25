DROP TABLE `trips`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_site_visits` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`visited_on` text NOT NULL,
	`visited_at` text,
	`companions` text,
	`notes` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_site_visits`("id", "site_id", "visited_on", "visited_at", "companions", "notes", "created_by", "created_at", "updated_at") SELECT "id", "site_id", "visited_on", "visited_at", "companions", "notes", "created_by", "created_at", "updated_at" FROM `site_visits`;--> statement-breakpoint
DROP TABLE `site_visits`;--> statement-breakpoint
ALTER TABLE `__new_site_visits` RENAME TO `site_visits`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `site_visits_site_idx` ON `site_visits` (`site_id`,`visited_on`);