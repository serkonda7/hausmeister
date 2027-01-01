// Loading items together with the caller's level. "Cannot see" and "does not
// exist" are the same answer (null / 404, never 403).
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { chunks } from '../db/chunks'
import type { DbOrTx } from '../db/client'
import { type Item, itemGrants, items, roles, users } from '../db/schema'
import { forbidden, notFound } from '../items/errors'
import { type AuthCtx, callerOf } from './ctx'
import {
	atLeast,
	type GrantRef,
	type ItemAuthFields,
	itemLevel,
	type Level,
	type VisibleLevel,
} from './levels'

export type LeveledItem<T = Item> = { item: T; level: VisibleLevel }

/** The ctx-relevant grants of the given items, grouped by item id. */
function loadGrants(db: DbOrTx, ctx: AuthCtx, itemIds: readonly string[]) {
	const byItem = new Map<string, GrantRef[]>()
	for (const ids of chunks([...new Set(itemIds)])) {
		const rows = db
			.select({
				itemId: itemGrants.itemId,
				principalId: itemGrants.principalId,
				level: itemGrants.level,
			})
			.from(itemGrants)
			.where(and(inArray(itemGrants.itemId, ids), eq(itemGrants.principalId, ctx.userId)))
			.all()
		for (const r of rows) {
			const list = byItem.get(r.itemId)
			if (list) list.push(r)
			else byItem.set(r.itemId, [r])
		}
	}
	return byItem
}

/**
 * The caller's level for each of a page of already-loaded items, keyed by item
 * id, with one grants query per 400 items (none for admins).
 */
export function itemLevels(
	db: DbOrTx,
	ctx: AuthCtx,
	rows: readonly ItemAuthFields[],
): Map<string, Level> {
	const out = new Map<string, Level>()
	if (rows.length === 0) return out
	const grants = ctx.admin
		? new Map<string, GrantRef[]>()
		: loadGrants(
				db,
				ctx,
				rows.map((r) => r.id),
			)
	for (const r of rows) out.set(r.id, itemLevel(ctx, r, grants.get(r.id) ?? []))
	return out
}

/**
 * Pairs each row with the caller's level, dropping rows below `min`. Rows from
 * a query that ANDed `visibleItemsWhere(ctx)` are never dropped at `min = view`;
 * the drop is a safety net, not a filter (filter in SQL).
 */
export function withLevels<T extends ItemAuthFields>(
	db: DbOrTx,
	ctx: AuthCtx,
	rows: readonly T[],
	min: VisibleLevel = 'view',
): LeveledItem<T>[] {
	const levels = itemLevels(db, ctx, rows)
	const out: LeveledItem<T>[] = []
	for (const item of rows) {
		const level = levels.get(item.id) ?? 'none'
		if (level !== 'none' && atLeast(level, min)) out.push({ item, level })
	}
	return out
}

/**
 * Loads one item with the caller's level. Returns null when the item does not
 * exist or the caller's level is below `min`; callers answer both with 404.
 */
export function loadItemForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	itemId: string,
	min: VisibleLevel = 'view',
): LeveledItem | null {
	const item = db.select().from(items).where(eq(items.id, itemId)).get()
	if (!item) return null
	const level = itemLevels(db, ctx, [item]).get(item.id) ?? 'none'
	if (level === 'none' || !atLeast(level, min)) return null
	return { item, level }
}

/**
 * ITEM_NOT_FOUND (404) when the caller cannot see the item (or it does not
 * exist), ITEM_FORBIDDEN (403) when it can see it but its level is below `min` (the item's
 * existence is no secret then). Returns the item with its level otherwise.
 */
export function requireItemForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	itemId: string,
	min: VisibleLevel = 'view',
): LeveledItem {
	const found = loadItemForCtx(db, ctx, itemId, 'view')
	if (!found) throw notFound()
	if (!atLeast(found.level, min)) throw forbidden()
	return found
}

/** Active users at `min` or above on the item, by name; `only` limits who is checked. */
function peopleAtLeast(db: DbOrTx, item: ItemAuthFields, min: Level, only?: readonly string[]) {
	const grants = db.select().from(itemGrants).where(eq(itemGrants.itemId, item.id)).all()
	return db
		.select({ id: users.id, name: users.displayName, role: roles })
		.from(users)
		.innerJoin(roles, eq(roles.id, users.role))
		.where(and(isNull(users.disabledAt), only && inArray(users.id, [...only])))
		.orderBy(users.displayName)
		.all()
		.filter((u) => atLeast(itemLevel({ userId: u.id, ...callerOf(u.role) }, item, grants), min))
		.map(({ id, name }) => ({ id, name }))
}

/** Active people who can edit this item. Callers must authorize access before exposing names. */
export function eligibleEditors(db: DbOrTx, itemId: string) {
	const item = db.select().from(items).where(eq(items.id, itemId)).get()
	return item ? peopleAtLeast(db, item, 'edit') : []
}

/** Which of `userIds` are active and can see the item. */
export function usersWhoSee(
	db: DbOrTx,
	item: ItemAuthFields,
	userIds: readonly string[],
): Set<string> {
	if (userIds.length === 0) return new Set()
	return new Set(peopleAtLeast(db, item, 'view', userIds).map((u) => u.id))
}
