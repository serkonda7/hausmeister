CREATE TABLE `location_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`location_id` text NOT NULL,
	`sha256` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	`original_name` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `location_photos_location_idx` ON `location_photos` (`location_id`,`sort`);--> statement-breakpoint
CREATE INDEX `location_photos_sha_idx` ON `location_photos` (`sha256`);