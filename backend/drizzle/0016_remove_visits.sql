DROP TABLE `site_visits`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_site_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`sha256` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	`original_name` text,
	`caption` text,
	`credit` text,
	`dated` text,
	`compare` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "site_photos_compare" CHECK(compare IN ('then','now'))
);
--> statement-breakpoint
INSERT INTO `__new_site_photos`("id", "site_id", "sha256", "mime", "bytes", "original_name", "caption", "credit", "dated", "compare", "sort", "created_by", "created_at") SELECT "id", "site_id", "sha256", "mime", "bytes", "original_name", "caption", "credit", "dated", "compare", "sort", "created_by", "created_at" FROM `site_photos`;--> statement-breakpoint
DROP TABLE `site_photos`;--> statement-breakpoint
ALTER TABLE `__new_site_photos` RENAME TO `site_photos`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `site_photos_site_idx` ON `site_photos` (`site_id`,`sort`);--> statement-breakpoint
CREATE INDEX `site_photos_sha_idx` ON `site_photos` (`sha256`);--> statement-breakpoint
CREATE UNIQUE INDEX `site_photos_compare_idx` ON `site_photos` (`site_id`,`compare`) WHERE compare is not null;