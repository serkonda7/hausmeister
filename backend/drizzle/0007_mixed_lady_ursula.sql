CREATE TABLE `maintenance_documents` (
	`history_id` text NOT NULL,
	`attachment_id` text NOT NULL,
	PRIMARY KEY(`history_id`, `attachment_id`),
	FOREIGN KEY (`history_id`) REFERENCES `maintenance_history`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `maintenance_history` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`title` text NOT NULL,
	`due_on` text NOT NULL,
	`completed_on` text NOT NULL,
	`completed_by` text,
	`cost_cents` integer,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `maintenance_tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`completed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `maintenance_history_task_idx` ON `maintenance_history` (`task_id`,`completed_on`);--> statement-breakpoint
CREATE TABLE `maintenance_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`title` text NOT NULL,
	`due_on` text NOT NULL,
	`every` integer NOT NULL,
	`unit` text NOT NULL,
	`assignee_id` text,
	`stopped` integer DEFAULT false NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `maintenance_item_idx` ON `maintenance_tasks` (`item_id`,`stopped`,`due_on`);--> statement-breakpoint
CREATE INDEX `maintenance_due_idx` ON `maintenance_tasks` (`stopped`,`due_on`);