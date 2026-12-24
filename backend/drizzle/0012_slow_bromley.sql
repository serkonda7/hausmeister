CREATE TABLE `site_grants` (
	`site_id` text NOT NULL,
	`principal_id` text NOT NULL,
	PRIMARY KEY(`site_id`, `principal_id`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`principal_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `site_grants_principal_idx` ON `site_grants` (`principal_id`);--> statement-breakpoint
CREATE TABLE `site_items` (
	`site_id` text NOT NULL,
	`item_id` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`site_id`, `item_id`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `site_items_item_idx` ON `site_items` (`item_id`);--> statement-breakpoint
CREATE TABLE `site_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`visit_id` text,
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
	FOREIGN KEY (`visit_id`) REFERENCES `site_visits`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "site_photos_compare" CHECK(compare IN ('then','now'))
);
--> statement-breakpoint
CREATE INDEX `site_photos_site_idx` ON `site_photos` (`site_id`,`sort`);--> statement-breakpoint
CREATE INDEX `site_photos_visit_idx` ON `site_photos` (`visit_id`);--> statement-breakpoint
CREATE INDEX `site_photos_sha_idx` ON `site_photos` (`sha256`);--> statement-breakpoint
CREATE UNIQUE INDEX `site_photos_compare_idx` ON `site_photos` (`site_id`,`compare`) WHERE compare is not null;--> statement-breakpoint
CREATE TABLE `site_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`version` integer NOT NULL,
	`article` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_revisions_site_idx` ON `site_revisions` (`site_id`,`version`);--> statement-breakpoint
CREATE TABLE `site_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`number` integer NOT NULL,
	`text` text NOT NULL,
	`url` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_sources_number_idx` ON `site_sources` (`site_id`,`number`);--> statement-breakpoint
CREATE TABLE `site_visits` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`trip_id` text,
	`visited_on` text NOT NULL,
	`visited_at` text,
	`companions` text,
	`notes` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`trip_id`) REFERENCES `trips`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `site_visits_site_idx` ON `site_visits` (`site_id`,`visited_on`);--> statement-breakpoint
CREATE INDEX `site_visits_trip_idx` ON `site_visits` (`trip_id`,`visited_on`);--> statement-breakpoint
CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`condition` text,
	`access` text,
	`access_note` text,
	`heritage` text,
	`built` text,
	`used_until` text,
	`summary` text,
	`article` text DEFAULT '' NOT NULL,
	`visibility` text DEFAULT 'household' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "sites_category" CHECK(category IN ('industry','railway','mining','military','castle','building','mill','religious','monument','other')),
	CONSTRAINT "sites_condition" CHECK(condition IN ('intact','altered','decayed','ruin','remains','gone')),
	CONSTRAINT "sites_access" CHECK(access IN ('free','permission','guided','closed')),
	CONSTRAINT "sites_heritage" CHECK(heritage IN ('building','ground')),
	CONSTRAINT "sites_visibility" CHECK(visibility IN ('household','private')),
	CONSTRAINT "sites_position" CHECK(lat between -90 and 90 and lng between -180 and 180)
);
--> statement-breakpoint
CREATE INDEX `sites_created_by_idx` ON `sites` (`created_by`);--> statement-breakpoint
CREATE TABLE `trips` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`started_on` text NOT NULL,
	`ended_on` text,
	`distance_km` real,
	`companions` text,
	`notes` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `trips_started_idx` ON `trips` (`started_on`);