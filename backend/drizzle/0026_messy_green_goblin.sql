CREATE TABLE `bibliography_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`sha256` text,
	`original_name` text,
	`script` text NOT NULL,
	`page_count` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `bibliography`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "bibliography_documents_script" CHECK(script IN ('roman','fraktur'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bibliography_documents_entry_idx` ON `bibliography_documents` (`entry_id`);--> statement-breakpoint
CREATE INDEX `bibliography_documents_sha_idx` ON `bibliography_documents` (`sha256`);--> statement-breakpoint
CREATE TABLE `bibliography_figures` (
	`id` text PRIMARY KEY NOT NULL,
	`page_id` text NOT NULL,
	`name` text NOT NULL,
	`sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `bibliography_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bibliography_figures_name_idx` ON `bibliography_figures` (`page_id`,`name`);--> statement-breakpoint
CREATE INDEX `bibliography_figures_sha_idx` ON `bibliography_figures` (`sha256`);--> statement-breakpoint
CREATE TABLE `bibliography_pages` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`number` integer NOT NULL,
	`sha256` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`markdown` text NOT NULL,
	`created_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`document_id`) REFERENCES `bibliography_documents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bibliography_pages_number_idx` ON `bibliography_pages` (`document_id`,`number`);--> statement-breakpoint
CREATE INDEX `bibliography_pages_sha_idx` ON `bibliography_pages` (`sha256`);