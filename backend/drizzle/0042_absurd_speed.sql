PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`aliases` text,
	`category` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`condition` text,
	`access` text,
	`access_note` text,
	`heritage` text,
	`usage` text,
	`hazards` text DEFAULT '[]' NOT NULL,
	`hazard_note` text,
	`security` text DEFAULT '[]' NOT NULL,
	`checked_on` text,
	`built` text,
	`used_until` text,
	`facts` text DEFAULT '[]' NOT NULL,
	`timeline` text DEFAULT '[]' NOT NULL,
	`summary` text,
	`article` text DEFAULT '' NOT NULL,
	`unconfirmed` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'household' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "sites_category" CHECK(category IN ('industry','railway','mining','military','castle','building','mill','religious','monument','other')),
	CONSTRAINT "sites_condition" CHECK(condition IN ('intact','altered','decayed','ruin','remains','gone')),
	CONSTRAINT "sites_access" CHECK(access IN ('free','grounds','permission','guided','closed')),
	CONSTRAINT "sites_heritage" CHECK(heritage IN ('building','ground')),
	CONSTRAINT "sites_usage" CHECK(usage IN ('in_use','partly_used','vacant')),
	CONSTRAINT "sites_visibility" CHECK(visibility IN ('household','private')),
	CONSTRAINT "sites_position" CHECK(lat between -90 and 90 and lng between -180 and 180)
);
--> statement-breakpoint
INSERT INTO `__new_sites`("id", "name", "aliases", "category", "lat", "lng", "condition", "access", "access_note", "heritage", "built", "used_until", "facts", "timeline", "summary", "article", "unconfirmed", "visibility", "created_by", "created_at", "updated_at", "version") SELECT "id", "name", "aliases", "category", "lat", "lng", "condition", "access", "access_note", "heritage", "built", "used_until", "facts", "timeline", "summary", "article", "unconfirmed", "visibility", "created_by", "created_at", "updated_at", "version" FROM `sites`;--> statement-breakpoint
DROP TABLE `sites`;--> statement-breakpoint
ALTER TABLE `__new_sites` RENAME TO `sites`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `sites_created_by_idx` ON `sites` (`created_by`);--> statement-breakpoint
CREATE TABLE `__new_site_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`name` text NOT NULL,
	`note` text,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`shape` text,
	`access` text,
	`hazards` text DEFAULT '[]' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "site_parts_position" CHECK(lat between -90 and 90 and lng between -180 and 180),
	CONSTRAINT "site_parts_access" CHECK(access IN ('free','permission','guided','closed'))
);
--> statement-breakpoint
INSERT INTO `__new_site_parts`("id", "site_id", "name", "note", "lat", "lng", "shape", "created_by", "created_at") SELECT "id", "site_id", "name", "note", "lat", "lng", "shape", "created_by", "created_at" FROM `site_parts`;--> statement-breakpoint
DROP TABLE `site_parts`;--> statement-breakpoint
ALTER TABLE `__new_site_parts` RENAME TO `site_parts`;--> statement-breakpoint
CREATE INDEX `site_parts_site_idx` ON `site_parts` (`site_id`);