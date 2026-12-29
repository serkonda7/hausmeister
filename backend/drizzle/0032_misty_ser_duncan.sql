CREATE TABLE `saved_filters` (
	`user_id` text NOT NULL,
	`table_key` text NOT NULL,
	`name` text NOT NULL,
	`filter_values` text NOT NULL,
	PRIMARY KEY(`user_id`, `table_key`, `name`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
