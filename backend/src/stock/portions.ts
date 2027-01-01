// Reading the portions of split stock items (item_stocks). No rows = not split. Writing them: ./service.ts.
// Authorization is the caller's: pass only ids of items the reader may see.
import { eq, inArray, sql } from 'drizzle-orm'
import { isLowStock } from 'shared/src/items/constants'
import type { StockPortion } from 'shared/src/items/types'
import type { AuthCtx } from '../authz/ctx'
import { chunks } from '../db/chunks'
import type { DbOrTx } from '../db/client'
import { items, itemStocks, users } from '../db/schema'

/** The portions of the split items among `itemIds`: the shared one first, then by name. */
export function portionsOfItems(
	db: DbOrTx,
	itemIds: readonly string[],
): Map<string, StockPortion[]> {
	const out = new Map<string, StockPortion[]>()
	for (const ids of chunks([...new Set(itemIds)])) {
		const rows = db
			.select({
				itemId: itemStocks.itemId,
				userId: itemStocks.userId,
				name: users.displayName,
				quantity: itemStocks.quantity,
				minQuantity: itemStocks.minQuantity,
			})
			.from(itemStocks)
			.leftJoin(users, eq(users.id, itemStocks.userId))
			.where(inArray(itemStocks.itemId, ids))
			.all()
		for (const { itemId, name, ...p } of rows) {
			const portion = { ...p, name: name ?? '' }
			const list = out.get(itemId)
			if (list) list.push(portion)
			else out.set(itemId, [portion])
		}
	}
	for (const list of out.values())
		list.sort(
			(a, b) =>
				Number(a.userId !== null) - Number(b.userId !== null) ||
				a.name.localeCompare(b.name, 'de'),
		)
	return out
}

export const isSplit = (db: DbOrTx, itemId: string): boolean =>
	!!db.select({ id: itemStocks.id }).from(itemStocks).where(eq(itemStocks.itemId, itemId)).get()

/** Low for this caller: their own or the shared portion of a split item, else the item itself. */
export const isLowFor = (
	ctx: Pick<AuthCtx, 'userId'>,
	item: { quantity: number; minQuantity: number | null },
	portions: readonly StockPortion[] | undefined,
): boolean =>
	portions
		? portions.some((p) => (p.userId === null || p.userId === ctx.userId) && isLowStock(p))
		: isLowStock(item)

/** The SQL twin of `isLowFor`, for queries over `items`. */
export const lowStockWhere = (ctx: Pick<AuthCtx, 'userId'>) =>
	sql`((${items.minQuantity} is not null and ${items.quantity} < ${items.minQuantity})
		or exists (select 1 from ${itemStocks} where ${itemStocks.itemId} = ${items.id}
			and (${itemStocks.userId} is null or ${itemStocks.userId} = ${ctx.userId})
			and ${itemStocks.quantity} < ${itemStocks.minQuantity}))`
