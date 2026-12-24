// SQL predicates over `items` that mirror `itemLevel` (./levels.ts) exactly.
// Every list and search query ANDs one of these in;
// nothing filters items in JS.
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { itemGrants, items } from '../db/schema'
import { can } from './actions'
import type { AuthCtx } from './ctx'
import { atLeast, grantLevelsAtLeast, levelCeiling, type VisibleLevel } from './levels'

/** `items` or an alias of it (`alias(items, "i")`), for self-joins. */
export type ItemsTableLike = {
	id: AnySQLiteColumn
	ownerKind: AnySQLiteColumn
	ownerId: AnySQLiteColumn
	visibility: AnySQLiteColumn
}

const TRUE = sql`1 = 1`
const FALSE = sql`1 = 0`

export function ownedItemsWhere(ctx: AuthCtx, table: ItemsTableLike = items): SQL {
	return and(eq(table.ownerKind, 'user'), eq(table.ownerId, ctx.userId)) as SQL
}

/** A direct grant gives the caller at least `min`. */
function grantAtLeastWhere(ctx: AuthCtx, min: VisibleLevel, t: ItemsTableLike): SQL {
	const principal = eq(itemGrants.principalId, ctx.userId)
	// Resolve the caller's grants once per statement using the principal index.
	// item_id is NOT NULL, so IN preserves the boolean predicate.
	return sql`${t.id} in (select ${itemGrants.itemId} from ${itemGrants} where ${inArray(
		itemGrants.level,
		grantLevelsAtLeast(min),
	)} and ${principal})`
}

/**
 * True exactly for the items where `itemLevel(ctx, item, grants) >= min`.
 * Composes with other conditions, joins and `items_fts`; never evaluates to
 * NULL, so `not(...)` gives the exact complement. Pass `table` when the query
 * uses an alias of `items`.
 */
export function itemsAtLeastWhere(
	ctx: AuthCtx,
	min: VisibleLevel,
	table: ItemsTableLike = items,
): SQL {
	if (ctx.admin) return TRUE
	// The ceiling caps everything, grants and ownership alike.
	if (!atLeast(levelCeiling(ctx), min)) return FALSE

	const parts: SQL[] = []
	if (can(ctx, 'items.read')) {
		// Household-owned items (any visibility): edit, or view without `items.write`.
		if (atLeast(can(ctx, 'items.write') ? 'edit' : 'view', min))
			parts.push(eq(table.ownerKind, 'household'))
		// Someone else's item with household visibility: view.
		if (atLeast('view', min)) parts.push(eq(table.visibility, 'household'))
	}
	parts.push(ownedItemsWhere(ctx, table), grantAtLeastWhere(ctx, min, table))
	return sql`(${or(...parts)})`
}

/** Items ctx can see (level >= view). AND it into every list and search query. */
export function visibleItemsWhere(ctx: AuthCtx, table: ItemsTableLike = items): SQL {
	return itemsAtLeastWhere(ctx, 'view', table)
}

/**
 * Items whose price ctx may see (level >= edit). Price filters and price sorting
 * must be restricted to these rows, or the sort order leaks hidden prices.
 */
export function moneyVisibleWhere(ctx: AuthCtx, table: ItemsTableLike = items): SQL {
	return itemsAtLeastWhere(ctx, 'edit', table)
}
