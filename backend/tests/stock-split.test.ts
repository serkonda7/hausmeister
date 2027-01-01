import { afterEach, beforeEach, expect, test } from 'bun:test'
import { and, eq, sql } from 'drizzle-orm'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { callerOf } from '../src/authz/ctx'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import {
	itemGrants,
	itemRelations,
	items,
	itemStocks,
	itemTypes,
	notifications,
	roles,
	stockMoves,
	users,
} from '../src/db/schema'
import { getItemHistory } from '../src/history/service'
import { updateItemType } from '../src/item-types/service'
import { changeItemType, getItem, updateItem } from '../src/items/service'
import { listItemRelations } from '../src/relations/service'
import { searchFacets, searchItems } from '../src/search/query'
import { adjustStock, splitStock } from '../src/stock/service'

const role = (id: string, level: 'read' | 'write') => ({
	id,
	name: id,
	items: level,
	map: level,
	types: 'none' as const,
	lending: false,
	tags: false,
	links: false,
})
const admin: AuthCtx = { userId: 'anna', admin: true, rights: ADMIN_RIGHTS }
const writer = (userId: string): AuthCtx => ({ userId, ...callerOf(role('writer', 'write')) })
const reader = (userId: string): AuthCtx => ({ userId, ...callerOf(role('reader', 'read')) })
const ben = writer('ben')
/** Reads household items only: `view`, or `use` with a grant. */
const carl = reader('carl')
let db: AppDb

beforeEach(() => {
	db = openDatabase(':memory:')
	db.insert(roles)
		.values([role('writer', 'write'), role('reader', 'read')])
		.run()
	for (const [id, r, disabledAt] of [
		['anna', ADMIN_ROLE_ID, null],
		['ben', 'writer', null],
		['carl', 'reader', null],
		['dora', 'writer', new Date()],
	] as const)
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: id + '@example.org',
				role: r,
				disabledAt,
			})
			.run()
	db.insert(itemTypes)
		.values([
			{ id: 'stock', name: 'Vorrat', tracking: 'stock', fields: [] },
			{ id: 'other', name: 'Anderer Vorrat', tracking: 'stock', fields: [] },
			{ id: 'single', name: 'Einzelstück', tracking: 'individual', fields: [] },
		])
		.run()
	addItem('beer', { quantity: 10, minQuantity: 2 })
})
afterEach(() => closeDatabase(db))

function addItem(id: string, more: Partial<typeof items.$inferInsert> = {}) {
	db.insert(items)
		.values({ id, typeId: 'stock', name: id, nameSort: id, ...more })
		.run()
}
const row = (id = 'beer') => db.select().from(items).where(eq(items.id, id)).get()!
const grant = (itemId: string, principalId: string, level: 'view' | 'use') =>
	db.insert(itemGrants).values({ itemId, principalId, level }).run()
const p = (userId: string | null, quantity: number, minQuantity: number | null = null) => ({
	userId,
	quantity,
	minQuantity,
})
const split = (portions: ReturnType<typeof p>[], id = 'beer', ctx = admin) =>
	splitStock(db, ctx, { id, version: row(id).version, portions })
const adjust = (
	ctx: AuthCtx,
	change: { delta?: number; quantity?: number; portion?: string | null },
	id = 'beer',
) => adjustStock(db, ctx, { id, reason: 'used', ...change })
const moves = () =>
	db
		.select()
		.from(stockMoves)
		.orderBy(sql`rowid`)
		.all()
		.map((m) => [m.delta, m.quantityAfter, m.portionUserId])
/** Unread low-stock notices as "user:portion". */
const notices = () =>
	db
		.select()
		.from(notifications)
		.where(and(eq(notifications.kind, 'stock.low'), sql`read_at is null`))
		.all()
		.map((n) => {
			const payload = n.payload as { portion?: string | null }
			const portion = 'portion' in payload ? (payload.portion ?? 'shared') : 'item'
			return `${n.userId}:${portion}`
		})
		.sort()
const amounts = (ctx = admin) =>
	getItem(db, ctx, 'beer').portions?.map((x) => [x.userId, x.quantity, x.minQuantity])

test('splitting sets the total, records the change and ending it adds up the minimums', () => {
	expect(getItem(db, admin, 'beer').portions).toBeNull()
	expect(split([p('ben', 4, 1), p(null, 6, 2), p('anna', 0)])).toEqual({ version: 2 })
	expect(row()).toMatchObject({ quantity: 10, minQuantity: null })
	expect(getItem(db, admin, 'beer').portions).toEqual([
		{ userId: null, name: '', quantity: 6, minQuantity: 2 },
		{ userId: 'anna', name: 'anna', quantity: 0, minQuantity: null },
		{ userId: 'ben', name: 'ben', quantity: 4, minQuantity: 1 },
	])
	// Same total: no ledger row. The same split again changes nothing.
	expect(moves()).toEqual([])
	expect(split([p(null, 6, 2), p('anna', 0), p('ben', 4, 1)])).toEqual({ version: 2 })

	// One move per changed portion; the removed one counts down.
	split([p(null, 5, 2), p('ben', 4, 1), p('carl', 3)])
	expect(moves().sort()).toEqual(
		[
			[-1, 12, null],
			[3, 12, 'carl'],
		].sort(),
	)
	expect(row().quantity).toBe(12)

	split([])
	expect(row()).toMatchObject({ quantity: 12, minQuantity: 3 })
	expect(getItem(db, admin, 'beer').portions).toBeNull()
	expect(moves()).toHaveLength(2)
	split([])

	split([p(null, 1)])
	expect(moves().at(-1)).toEqual([-11, 1, null])
	split([])
	expect(row().minQuantity).toBeNull()
})

test('split is refused for duplicates, non-stock items, unsuitable users and stale versions', () => {
	expect(() => split([p(null, 1), p(null, 2)])).toThrow('STOCK_SPLIT_INVALID')
	expect(() => split([p('ben', 1), p('ben', 2)])).toThrow('STOCK_SPLIT_INVALID')
	addItem('drill', { typeId: 'single' })
	expect(() => split([p(null, 1)], 'drill')).toThrow('STOCK_NOT_TRACKED')
	expect(() => split([p('dora', 1)])).toThrow('STOCK_USER_INVALID')
	expect(() => split([p('nobody', 1)])).toThrow('STOCK_USER_INVALID')
	addItem('secret', { ownerKind: 'user', ownerId: 'anna', visibility: 'private' })
	expect(() => split([p('carl', 1)], 'secret')).toThrow('STOCK_USER_INVALID')
	expect(() => splitStock(db, admin, { id: 'beer', version: 7, portions: [p(null, 1)] })).toThrow(
		'VERSION_CONFLICT',
	)

	// A portion that is already there may stay after its person was disabled.
	split([p('ben', 4)])
	db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, 'ben')).run()
	split([p('ben', 5), p(null, 1)])
	expect(row().quantity).toBe(6)
})

test('splitting needs edit, adjusting needs use, invisible items are not found', () => {
	expect(() => split([p(null, 1)], 'beer', carl)).toThrow('ITEM_FORBIDDEN')
	split([p(null, 5), p('ben', 5)])
	expect(() => adjust(carl, { delta: -1 })).toThrow('ITEM_FORBIDDEN')
	grant('beer', 'carl', 'use')
	expect(adjust(carl, { delta: -1, portion: 'ben' }).quantity).toBe(9)

	addItem('secret', { ownerKind: 'user', ownerId: 'anna', visibility: 'private' })
	for (const run of [
		() => split([p(null, 1)], 'secret', ben),
		() => adjust(ben, { delta: -1 }, 'secret'),
		() => getItem(db, ben, 'secret'),
	])
		expect(run).toThrow('ITEM_NOT_FOUND')
})

test('adjusting a split item changes one portion and the total', () => {
	expect(() => adjust(ben, { delta: -1, portion: null })).toThrow('STOCK_PORTION_NOT_FOUND')
	split([p(null, 5, 1), p('ben', 5, 1)])
	expect(adjust(ben, { delta: -2 })).toMatchObject({ quantity: 8, lowStock: false })
	expect(adjust(admin, { delta: -1 })).toMatchObject({ quantity: 7 })
	expect(adjust(admin, { quantity: 0, portion: 'ben' })).toMatchObject({
		quantity: 4,
		lowStock: true,
	})
	expect(amounts()).toEqual([
		[null, 4, 1],
		['ben', 0, 1],
	])
	expect(moves()).toEqual([
		[-2, 8, 'ben'],
		[-1, 7, null],
		[-3, 4, 'ben'],
	])
	expect(() => adjust(ben, { delta: -1 })).toThrow('STOCK_NEGATIVE')
	expect(() => adjust(ben, { delta: -1, portion: 'carl' })).toThrow('STOCK_PORTION_NOT_FOUND')
	const { version } = row()
	expect(adjust(ben, { quantity: 0 })).toEqual({ quantity: 4, version, lowStock: true })

	split([p('ben', 1)])
	expect(() => adjust(admin, { delta: -1 })).toThrow('STOCK_PORTION_REQUIRED')

	const history = getItemHistory(db, admin, { itemId: 'beer' })
	const diffs = history.entries.filter((e) => e.action === 'item.stock_adjusted')
	expect(diffs.map((e) => e.diff.portion).sort()).toEqual(['ben', 'ben', null].sort())
	expect(diffs.find((e) => e.diff.portion === null)?.diff.quantity).toEqual({ from: 5, to: 4 })
	expect(history.entries.filter((e) => e.action === 'item.stock_split')).toHaveLength(2)
})

test('history names the people in portions', () => {
	split([p('ben', 1), p('carl', 1)])
	split([])
	adjust(admin, { delta: -1 })
	const history = getItemHistory(db, admin, { itemId: 'beer' })
	expect(history.names.users).toMatchObject({ ben: 'ben', carl: 'carl' })
	expect(history.entries.find((e) => e.action === 'item.stock_adjusted')?.diff.portion).toBe(
		undefined,
	)
})

test('items.update keeps the total and minimum of a split item', () => {
	split([p(null, 10)])
	const update = (change: { quantity?: number; minQuantity?: number | null; name?: string }) =>
		updateItem(db, admin, { id: 'beer', version: row().version, ...change })
	expect(() => update({ quantity: 11 })).toThrow('STOCK_SPLIT')
	expect(() => update({ minQuantity: 1 })).toThrow('STOCK_SPLIT')
	update({ quantity: 10, minQuantity: null, name: 'Bier' })
	expect(row()).toMatchObject({ name: 'Bier', quantity: 10 })
})

test('low stock counts the own and the shared portion only', () => {
	split([p(null, 5, 1), p('ben', 0, 1), p('carl', 5, 1)])
	addItem('crate', { quantity: 1 })
	db.insert(itemRelations).values({ fromItemId: 'crate', toItemId: 'beer', kind: 'fits' }).run()
	const low = (ctx: AuthCtx) => ({
		filtered: searchItems(db, ctx, { lowStock: true }).items.map((i) => i.id),
		row: searchItems(db, ctx, {}).items.find((i) => i.id === 'beer')?.lowStock,
		facet: searchFacets(db, ctx, { lowStock: true }).types.find((t) => t.id === 'stock')?.count,
		relation: listItemRelations(db, ctx, 'crate').relations[0]?.other.lowStock,
	})
	const yes = { filtered: ['beer'], row: true, facet: 1, relation: true }
	const no = { filtered: [], row: false, facet: 0, relation: false }
	expect(low(ben)).toEqual(yes)
	expect(low(carl)).toEqual(no)
	adjust(admin, { quantity: 0, portion: null })
	expect(low(carl)).toEqual(yes)
	expect(searchItems(db, carl, {}).items.find((i) => i.id === 'beer')?.portions).toHaveLength(3)
})

test('each portion has its own low-stock notice', () => {
	split([p(null, 5, 2), p('ben', 5, 2), p('carl', 5, 2)])
	expect(notices()).toEqual([])
	adjust(admin, { quantity: 1, portion: 'carl' })
	expect(notices()).toEqual(['carl:carl'])
	// Shared: the item's owners (household: admins and writers), not the actor.
	adjust(ben, { quantity: 1, portion: null })
	expect(notices()).toEqual(['anna:shared', 'carl:carl'])
	// Low again while the notice is unread: no second one.
	adjust(admin, { quantity: 5, portion: null })
	adjust(admin, { quantity: 1, portion: null })
	adjust(admin, { quantity: 0, portion: null })
	expect(notices()).toEqual(['ben:shared', 'carl:carl'])
	adjust(admin, { quantity: 1, portion: 'ben' })
	expect(notices()).toEqual(['ben:ben', 'ben:shared', 'carl:carl'])
	adjust(admin, { quantity: 9, portion: 'carl' })
	expect(notices()).toEqual(['ben:ben', 'ben:shared'])

	// Merging: 11 of min 6 is fine, so everything is withdrawn.
	adjust(admin, { quantity: 9, portion: null })
	split([])
	expect(notices()).toEqual([])
})

test('splitting and merging move the notice to what is low now', () => {
	adjust(admin, { quantity: 1 })
	expect(notices()).toEqual(['ben:item'])
	split([p(null, 1), p('carl', 0, 3)])
	expect(notices()).toEqual(['carl:carl'])
	split([])
	expect(notices()).toEqual(['ben:item'])
	split([p(null, 0, 1), p('carl', 3)])
	expect(notices()).toEqual(['ben:shared'])
})

test('no personal notice for someone who lost access or was disabled', () => {
	addItem('secret', { ownerKind: 'user', ownerId: 'anna', visibility: 'private' })
	grant('secret', 'carl', 'view')
	split([p('carl', 5, 2), p('ben', 5, 2)], 'beer')
	split([p('carl', 5, 2)], 'secret')
	db.delete(itemGrants).run()
	adjust(admin, { quantity: 0, portion: 'carl' }, 'secret')
	db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, 'ben')).run()
	adjust(admin, { quantity: 0, portion: 'ben' })
	expect(notices()).toEqual([])
})

test('a type change keeps the split for stock types and ends it otherwise', () => {
	split([p(null, 1, 2), p('ben', 3)])
	expect(notices()).toEqual(['ben:shared'])
	const change = (typeId: string) =>
		changeItemType(db, admin, { id: 'beer', version: row().version, typeId, confirm: true })
	change('other')
	expect(amounts()).toHaveLength(2)
	change('single')
	expect(amounts()).toBeUndefined()
	expect(row()).toMatchObject({ quantity: 4, minQuantity: null, typeId: 'single' })
	expect(notices()).toEqual([])
	expect(db.select().from(itemStocks).all()).toEqual([])
})

test('a type that stops being stock ends the splits of its items', async () => {
	split([p(null, 1, 2), p('ben', 3)])
	const { version } = row()
	const result = await updateItemType(db, admin, {
		id: 'stock',
		name: 'Vorrat',
		icon: null,
		tracking: 'individual',
		parentId: null,
		fields: [],
		deleteFields: [],
	})
	expect(result.status).toBe('saved')
	expect(amounts()).toBeUndefined()
	expect(row()).toMatchObject({ quantity: 4, minQuantity: null, version: version + 1 })
	expect(notices()).toEqual([])
})
