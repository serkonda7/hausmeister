// How much of an item is out on loan. Apart from ./service.ts so that the items module can ask too.
import { and, eq, sql } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import { loans } from '../db/schema'

/** Sum of the quantities that are out. */
export function outQuantity(db: DbOrTx, itemId: string): number {
	return (
		db
			.select({ n: sql<number>`coalesce(sum(${loans.quantity}), 0)` })
			.from(loans)
			.where(and(eq(loans.itemId, itemId), eq(loans.status, 'out')))
			.get()?.n ?? 0
	)
}

export const isLent = (db: DbOrTx, itemId: string) => outQuantity(db, itemId) > 0
