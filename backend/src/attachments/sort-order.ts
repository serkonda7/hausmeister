import { eq } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import type { locationPhotos, sitePhotos } from '../db/schema'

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
