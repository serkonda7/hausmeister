CREATE TABLE `item_stocks` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`user_id` text,
	`quantity` real NOT NULL,
	`min_quantity` real,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_stocks_user_idx` ON `item_stocks` (`item_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `item_stocks_shared_idx` ON `item_stocks` (`item_id`) WHERE user_id IS NULL;--> statement-breakpoint
ALTER TABLE `stock_moves` ADD `portion_user_id` text REFERENCES users(id) ON DELETE set null;