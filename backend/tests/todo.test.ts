import { afterEach, beforeEach, expect, test } from 'bun:test'
import { addDays } from 'shared/src/reminders'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import { items, itemTypes, maintenanceTasks, users } from '../src/db/schema'
import { listOpenMaintenance } from '../src/maintenance/service'
import { listUpcomingDates } from '../src/reminders/upcoming'

const today = '2026-03-01'
const anna: AuthCtx = { userId: 'anna', admin: false, rights: ADMIN_RIGHTS }
const ben: AuthCtx = { ...anna, userId: 'ben' }
let db: AppDb

beforeEach(() => {
	db = openDatabase(':memory:')
	for (const id of ['anna', 'ben'])
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: id + '@example.org',
				role: ADMIN_ROLE_ID,
			})
			.run()
	const date = { kind: 'date', reminder: true }
	db.insert(itemTypes)
		.values([
			{
				id: 'device',
				name: 'Gerät',
				fields: [
					{ ...date, key: 'warranty', label: 'Garantie bis' },
					{ kind: 'date', key: 'built', label: 'Gebaut am' },
				],
			},
			{
				id: 'car',
				parentId: 'device',
				name: 'Auto',
				icon: 'car',
				fields: [{ ...date, key: 'inspection', label: 'HU bis' }],
			},
		])
		.run()
})
afterEach(() => closeDatabase(db))

function addItem(
	id: string,
	attributes: Record<string, unknown> = {},
	more: Partial<typeof items.$inferInsert> = {},
) {
	db.insert(items)
		.values({ id, typeId: 'device', name: id, nameSort: id, attributes, ...more })
		.run()
}

const upcoming = (ctx = anna) => listUpcomingDates(db, ctx, today)

test('upcoming dates cover today to 30 days ahead, by date and name', () => {
	addItem('last', { warranty: addDays(today, 30) })
	addItem('b-today', { warranty: today })
	addItem('a-today', { warranty: today, built: today })
	addItem('yesterday', { warranty: addDays(today, -1) })
	addItem('too-late', { warranty: addDays(today, 31) })
	addItem('not-a-reminder', { built: today })
	expect(upcoming().map((d) => d.item.id)).toEqual(['a-today', 'b-today', 'last'])
})

test('upcoming dates include inherited fields and check each field on its own', () => {
	const inspection = addDays(today, 5)
	const warranty = addDays(today, 9)
	const more = { typeId: 'car', priceCents: 100 }
	addItem('golf', { inspection, warranty }, more)
	addItem('polo', { inspection: addDays(today, 90), warranty }, more)
	const golf = { id: 'golf', name: 'golf', typeIcon: 'car' }
	const inherited = { field: 'warranty', label: 'Garantie bis', date: warranty }
	expect(upcoming()).toEqual([
		{ item: golf, field: 'inspection', label: 'HU bis', date: inspection },
		{ item: golf, ...inherited },
		{ item: { id: 'polo', name: 'polo', typeIcon: 'car' }, ...inherited },
	])
})

test('upcoming dates leave out gone items and those the caller cannot see', () => {
	const due = { warranty: today }
	for (const status of ['archived', 'given_away', 'sold', 'disposed'] as const)
		addItem(status, due, { status })
	addItem('private', due, { ownerKind: 'user', ownerId: 'ben', visibility: 'private' })
	expect(upcoming()).toEqual([])
	expect(upcoming(ben).map((d) => d.item.id)).toEqual(['private'])
})

test('todo maintenance is announced or overdue, and assigned to the caller or nobody', () => {
	addItem('boiler')
	const add = (
		id: string,
		days: number,
		more: Partial<typeof maintenanceTasks.$inferInsert> = {},
	) =>
		db
			.insert(maintenanceTasks)
			.values({
				id,
				itemId: 'boiler',
				title: id,
				dueOn: addDays(today, days),
				every: 0,
				unit: 'days',
				...more,
			})
			.run()
	add('overdue', -40)
	add('mine', 1, { assigneeId: 'anna' })
	// Every 8 days: announced 2 days ahead.
	add('weekly', 2, { every: 8 })
	add('edge', 30)
	add('theirs', 1, { assigneeId: 'ben' })
	add('weekly-later', 3, { every: 8 })
	add('later', 31)
	add('stopped', 1, { stopped: true })
	const open = (input: { mine?: boolean; todo?: boolean }) =>
		listOpenMaintenance(db, anna, input, today).map((t) => t.id)
	expect(open({ todo: true })).toEqual(['overdue', 'mine', 'weekly', 'edge'])
	expect(open({ todo: true, mine: true })).toEqual(['mine'])
	expect(open({ mine: true })).toEqual(['mine'])
	expect(open({}).sort()).toEqual(
		['overdue', 'mine', 'weekly', 'edge', 'theirs', 'weekly-later', 'later'].sort(),
	)
})
