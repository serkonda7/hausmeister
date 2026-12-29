// Keeps bibliography_pages_fts (hand-written migration drizzle/0036_*.sql, deliberately
// not in db/schema.ts) in step with the text of the scanned pages, from application code.
// Index text and query go through the same normalizeSearchText.
//
// FTS5 cannot index the page_id column: every change here handles its whole set of pages
// in one scan of the table.
import { eq, inArray, sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { normalizeSearchText } from 'shared/src/normalize'
import type { DbOrTx } from '../db/client'
import { bibliographyPages } from '../db/schema'
import { plainText } from './markdown'

export const pagesFts = sqliteTable('bibliography_pages_fts', {
	pageId: text('page_id').notNull(),
	/** That of the page the text was taken from. */
	version: integer('version').notNull(),
	text: text('text').notNull(),
})

const CHUNK = 200

/** (Re)writes the index rows of these pages. Ids that no longer exist are only removed. Returns the number written. */
export function indexPages(tx: DbOrTx, ids: readonly string[]): number {
	const unique = [...new Set(ids)]
	if (!unique.length) return 0
	tx.delete(pagesFts)
		.where(sql`${pagesFts.pageId} in (select value from json_each(${JSON.stringify(unique)}))`)
		.run()
	const insert = tx
		.insert(pagesFts)
		.values({
			pageId: sql.placeholder('pageId'),
			version: sql.placeholder('version'),
			text: sql.placeholder('text'),
		})
		.prepare()
	let written = 0
	for (let i = 0; i < unique.length; i += CHUNK) {
		const rows = tx
			.select({
				id: bibliographyPages.id,
				version: bibliographyPages.version,
				markdown: bibliographyPages.markdown,
			})
			.from(bibliographyPages)
			.where(inArray(bibliographyPages.id, unique.slice(i, i + CHUNK)))
			.all()
		for (const page of rows)
			insert.run({
				pageId: page.id,
				version: page.version,
				text: normalizeSearchText(plainText(page.markdown)),
			})
		written += rows.length
	}
	return written
}

/** Before the document row is deleted: its pages say which rows to remove. */
export function removePagesFromIndex(tx: DbOrTx, documentId: string): void {
	const pages = tx
		.select({ id: bibliographyPages.id })
		.from(bibliographyPages)
		.where(eq(bibliographyPages.documentId, documentId))
	tx.delete(pagesFts).where(inArray(pagesFts.pageId, pages)).run()
}

/**
 * At every start: writes the pages that are missing or indexed with another version (all of
 * them after the migration) and drops rows without a page. Compares ids and versions only.
 * Returns the number of pages written.
 */
export function ensurePageIndex(db: DbOrTx): number {
	return db.transaction((tx) => {
		const pages = new Map(
			tx
				.select({ id: bibliographyPages.id, version: bibliographyPages.version })
				.from(bibliographyPages)
				.all()
				.map((p) => [p.id, p.version]),
		)
		const indexed = new Set<string>()
		const broken = new Set<string>()
		const rows = tx
			.select({ pageId: pagesFts.pageId, version: pagesFts.version })
			.from(pagesFts)
			.all()
		for (const row of rows) {
			// Gone, outdated or there twice.
			if (indexed.has(row.pageId) || pages.get(row.pageId) !== row.version)
				broken.add(row.pageId)
			indexed.add(row.pageId)
		}
		for (const id of pages.keys()) if (!indexed.has(id)) broken.add(id)
		return indexPages(tx, [...broken])
	})
}
