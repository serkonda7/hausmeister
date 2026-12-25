CREATE TABLE `bibliography` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`author` text,
	`publisher` text,
	`year` text,
	`url` text,
	`item_id` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `bibliography_item_idx` ON `bibliography` (`item_id`);--> statement-breakpoint
CREATE INDEX `bibliography_url_idx` ON `bibliography` (`url`);--> statement-breakpoint
CREATE INDEX `bibliography_created_by_idx` ON `bibliography` (`created_by`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_site_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`number` integer NOT NULL,
	`entry_id` text,
	`pages` text,
	`text` text,
	`url` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`entry_id`) REFERENCES `bibliography`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "site_sources_content" CHECK((entry_id is null) <> (text is null))
);
--> statement-breakpoint
-- Existing sources keep their own text and url; drizzle's version would select the new columns, which the old table lacks.
INSERT INTO `__new_site_sources`("id", "site_id", "number", "text", "url", "created_at") SELECT "id", "site_id", "number", "text", "url", "created_at" FROM `site_sources`;--> statement-breakpoint
DROP TABLE `site_sources`;--> statement-breakpoint
ALTER TABLE `__new_site_sources` RENAME TO `site_sources`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `site_sources_number_idx` ON `site_sources` (`site_id`,`number`);--> statement-breakpoint
CREATE INDEX `site_sources_entry_idx` ON `site_sources` (`entry_id`);