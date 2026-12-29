ALTER TABLE `bibliography_documents` ADD `pdf_sha256` text;--> statement-breakpoint
ALTER TABLE `bibliography_pages` ADD `words` text;--> statement-breakpoint
UPDATE `bibliography_documents` SET `pdf_sha256` = `sha256`;--> statement-breakpoint
-- Hand-written from here (drizzle-kit cannot model virtual tables), like items_fts in 0001.
-- The text of the scanned pages, normalized like the query. bibliography/page-index.ts keeps
-- it in step and fills it at the first start after this migration. `version` is that of the
-- page the text was taken from.
CREATE VIRTUAL TABLE `bibliography_pages_fts` USING fts5(
	page_id UNINDEXED,
	version UNINDEXED,
	text,
	tokenize = 'trigram remove_diacritics 1'
);
