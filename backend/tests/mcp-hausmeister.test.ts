import { afterAll, beforeAll, expect, test } from 'bun:test'
import { type } from 'arktype'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { closeDb, getDb } from '../src/db/client'
import { itemTypes, users } from '../src/db/schema'
import { getEnv } from '../src/env'
import { hausmeisterTools } from '../src/mcp/tools/hausmeister'

const anna: AuthCtx = { userId: 'anna', admin: true, rights: ADMIN_RIGHTS }
const gast: AuthCtx = {
	userId: 'gast',
	admin: false,
	rights: {
		items: 'read',
		map: 'none',
		types: 'none',
		lending: false,
		tags: false,
		links: false,
	},
}
const path = getEnv().DATABASE_PATH

beforeAll(() => {
	// The tools use the process-wide database: point it at a disposable one.
	closeDb()
	getEnv().DATABASE_PATH = ':memory:'
	const db = getDb()
	for (const id of ['anna', 'gast'])
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: id + '@example.org',
				role: ADMIN_ROLE_ID,
			})
			.run()
	db.insert(itemTypes)
		.values({
			id: 'tool',
			name: 'Werkzeug',
			tracking: 'stock',
			fields: [{ kind: 'text', key: 'brand', label: 'Marke' }],
		})
		.run()
})
afterAll(() => {
	closeDb()
	getEnv().DATABASE_PATH = path
})

/** Like the server: validate, call, encode as JSON. */
// oxlint-disable-next-line typescript/no-explicit-any -- results are whatever JSON the tool answers
async function call<T = any>(name: string, input: unknown = {}, ctx = anna): Promise<T> {
	const t = hausmeisterTools.find((x) => x.name === name)!
	const data = t.input(input)
	if (data instanceof type.errors) throw new Error(`${name}: ${data.summary}`)
	const out = await t.handler({ ctx, data } as never)
	return JSON.parse(JSON.stringify(out ?? { ok: true }))
}

test('tools are well-formed and neither delete, share nor administer', () => {
	const names = hausmeisterTools.map((t) => t.name)
	expect(new Set(names).size).toBe(names.length)
	for (const t of hausmeisterTools) {
		expect(t.name).toMatch(/^[a-z]+(_[a-z]+)*$/)
		expect(t.inputSchema.type).toBe('object')
		expect(t.name).not.toMatch(
			/delete|remove|share|grant|owner|visib|transfer|admin|merge|split|archive/,
		)
		expect(t.write).toBe(!/^(search|get|list|lookup)_/.test(t.name))
		if (t.idempotent) expect(t.write).toBe(true)
	}
})

test('create, search, read, update, count, lend and return', async () => {
	const room = await call('create_location', { name: 'Keller' })
	const made = await call('create_item', {
		typeId: 'tool',
		name: 'Akkuschrauber',
		quantity: 3,
		priceCents: 4999,
		attributes: { brand: 'Bosch' },
	})
	const found = await call('search_items', { q: 'schrauber' })
	expect(found.total).toBe(1)
	expect(found.items[0]).toMatchObject({ id: made.id, version: 1, level: 'manage' })
	expect(found.items[0]).not.toHaveProperty('photoId')

	const detail = await call('get_item', { id: made.id })
	expect(detail.type.fields.map((f: { key: string }) => f.key)).toEqual(['brand'])
	const updated = await call('update_item', {
		id: made.id,
		version: detail.item.version,
		name: 'Bohrschrauber',
		attributes: { brand: 'Makita' },
		tags: ['Werkstatt'],
	})
	expect(updated.version).toBe(2)
	await expect(call('update_item', { id: made.id, version: 1, name: 'Alt' })).rejects.toThrow(
		'VERSION_CONFLICT',
	)

	const moved = await call('move_item', { id: made.id, version: 2, locationId: room.id })
	const stock = await call('adjust_stock', { id: made.id, delta: -1, reason: 'used' })
	expect(stock.quantity).toBe(2)
	expect(stock.version).toBeGreaterThan(moved.version)
	expect(
		await call('tag_items', {
			items: [{ id: made.id, version: stock.version }],
			add: ['Keller'],
			remove: [],
		}),
	).toEqual({ count: 1 })

	const { loanId } = await call('checkout_item', { itemId: made.id, dueOn: '2030-01-31' })
	expect((await call('get_item_loans', { itemId: made.id })).open[0].id).toBe(loanId)
	expect((await call('list_loans')).mine[0].id).toBe(loanId)
	await call('return_loan', { loanId })
	expect((await call('get_item_loans', { itemId: made.id })).open).toEqual([])

	const history = await call('get_item_history', { itemId: made.id })
	expect(history.entries.map((e: { action: string }) => e.action)).toContain('item.lent')
	expect(await call('lookup_code', { code: made.shortCode })).toEqual({
		kind: 'item',
		id: made.id,
	})
})

test('search pages are capped', async () => {
	for (let i = 0; i < 30; i++) await call('create_item', { typeId: 'tool', name: `Nagel ${i}` })
	const page = await call('search_items', { q: 'nagel' })
	expect(page.items).toHaveLength(25)
	expect(page.total).toBe(30)
	expect(page.nextCursor).toBeString()
	await expect(call('search_items', { limit: 51 })).rejects.toThrow('limit')
})

test('a private item stays invisible to others', async () => {
	const { id } = await call('create_item', {
		typeId: 'tool',
		name: 'Tagebuch',
		visibility: 'private',
	})
	expect((await call('search_items', { q: 'Tagebuch' }, gast)).total).toBe(0)
	await expect(call('get_item', { id }, gast)).rejects.toThrow('ITEM_NOT_FOUND')
})

test('maintenance is created and completed', async () => {
	const { id: itemId } = await call('create_item', { typeId: 'tool', name: 'Heizung' })
	const { tasks } = await call('create_maintenance', {
		itemId,
		title: 'Wartung',
		dueOn: '2020-05-01',
		every: 12,
	})
	expect(tasks).toHaveLength(1)
	expect((await call('list_open_maintenance', { todo: true }))[0].id).toBe(tasks[0].id)
	const done = await call('complete_maintenance', {
		itemId,
		taskId: tasks[0].id,
		version: tasks[0].version,
		completedOn: '2020-05-02',
		costCents: 12000,
	})
	expect(done.tasks[0].dueOn).toBe('2021-05-02')
	const full = await call('get_item_maintenance', { itemId })
	expect(full.history[0]).toMatchObject({ costCents: 12000, note: null })
})

test('the remaining tools answer', async () => {
	const a = await call('create_item', { typeId: 'tool', name: 'Beutel' })
	const b = await call('create_item', { typeId: 'tool', name: 'Sauger' })
	await call('add_item_relation', { fromItemId: a.id, toItemId: b.id, kind: 'fits' })
	expect((await call('get_item_relations', { itemId: a.id })).relations).toHaveLength(1)
	await call('set_item_status', { id: a.id, version: a.version, status: 'disposed' })
	expect((await call('search_items', { q: 'Beutel' })).total).toBe(0)

	const top = await call('create_location', { name: 'Haus' })
	const sub = await call('create_location', { name: 'Regal' })
	await call('move_location', { id: sub.id, parentId: top.id })
	await call('update_location', { id: sub.id, notes: 'links' })
	const tree = await call('list_locations')
	expect(tree.find((l: { id: string }) => l.id === top.id).children[0].notes).toBe('links')
	expect((await call('get_location', { id: sub.id })).path[0].id).toBe(top.id)

	expect((await call('list_item_types'))[0]).toEqual({
		id: 'tool',
		name: 'Werkzeug',
		tracking: 'stock',
		canEdit: true,
	})
	expect((await call('get_item_type', { id: 'tool' })).fields).toHaveLength(1)
	expect((await call('list_tags')).length).toBeGreaterThan(0)
	expect(await call('list_contacts')).toEqual([])
	expect((await call('list_people')).users).toHaveLength(2)
	expect(await call('list_upcoming_dates')).toEqual([])

	const { loanId } = await call('request_loan', { itemId: b.id }, gast)
	expect(loanId).toBeString()
})
