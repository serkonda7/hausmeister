CREATE TABLE `map_pins` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`location_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "map_pins_position" CHECK(lat between -90 and 90 and lng between -180 and 180)
);
--> statement-breakpoint
CREATE INDEX `map_pins_location_idx` ON `map_pins` (`location_id`);