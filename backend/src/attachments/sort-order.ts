import { eq, type SQL, sql } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import type { attachments, locationPhotos, sitePhotos } from '../db/schema'

/** The `sort` that puts a new row behind those that match `where`. */
export const nextSort = (
	db: DbOrTx,
	table: typeof attachments | typeof sitePhotos | typeof locationPhotos,
	where: SQL,
): number =>
	db
		.select({ next: sql<number>`coalesce(max(${table.sort}), -1) + 1` })
		.from(table)
		.where(where)
		.get()!.next

/** Numbers the `sort` column of a photo table consecutively in the order given. */
export function writeSortOrder(
	db: DbOrTx,
	table: typeof sitePhotos | typeof locationPhotos,
	rows: { id: string; sort: number }[],
): void {
	for (const [sort, row] of rows.entries()) {
		if (row.sort === sort) continue
		db.update(table).set({ sort }).where(eq(table.id, row.id)).run()
	}
}
