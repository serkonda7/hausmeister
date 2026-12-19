CREATE TABLE `builtin_types` (
	`key` text PRIMARY KEY NOT NULL,
	`type_id` text,
	`base` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`type_id`) REFERENCES `item_types`(`id`) ON UPDATE no action ON DELETE set null
);
