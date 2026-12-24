// Items named on the loans and transfers pages.
// The people involved see an item's name there even when they cannot see the item itself (it was lent or offered to them on purpose); its short code stays hidden then.
import { eq, inArray } from 'drizzle-orm'
import type { LinkedItem } from 'shared/src/items/types'
import { itemLevels, type Level } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { DbOrTx } from '../db/client'
import { items, itemTypes } from '../db/schema'

/** By item id, with the caller's level. Callers only pass ids of loans and transfers the caller may see. */
export function linkedItems(
	db: DbOrTx,
	ctx: AuthCtx,
	itemIds: readonly string[],
): Map<string, { item: LinkedItem; level: Level }> {
	if (itemIds.length === 0) return new Map()
	const rows = db
		.select({
			id: items.id,
			name: items.name,
			shortCode: items.shortCode,
			ownerKind: items.ownerKind,
			ownerId: items.ownerId,
			visibility: items.visibility,
			typeIcon: itemTypes.icon,
		})
		.from(items)
		.innerJoin(itemTypes, eq(itemTypes.id, items.typeId))
		.where(inArray(items.id, [...new Set(itemIds)]))
		.all()
	const levels = itemLevels(db, ctx, rows)
	return new Map(
		rows.map((r) => {
			const level = levels.get(r.id) ?? 'none'
			const visible = level !== 'none'
			const { id, name, typeIcon } = r
			return [
				id,
				{
					level,
					item: { id, name, typeIcon, visible, shortCode: visible ? r.shortCode : null },
				},
			]
		}),
	)
}
