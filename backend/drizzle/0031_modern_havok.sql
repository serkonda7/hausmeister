ALTER TABLE `bibliography_pages` ADD `checked` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `bibliography_pages_checked_idx` ON `bibliography_pages` (`document_id`,`checked`);--> statement-breakpoint
-- Until now the whole document was checked at once, which deleted its PDF.
UPDATE `bibliography_pages` SET `checked` = true WHERE `document_id` IN (SELECT `id` FROM `bibliography_documents` WHERE `sha256` IS NULL);
