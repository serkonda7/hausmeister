// "Zu erledigen" on the start page: its rows (src/lib/home-todo.ts) and the list in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { formatIsoDay, isoDayInBerlin } from 'shared/src/format'
import type { LoanActions, LoanListRow } from 'shared/src/loans/types'
import { addDays, type UpcomingDate } from 'shared/src/reminders'
import type { TransferListRow } from 'shared/src/transfers/types'
import { type MaintenanceRow, todoRows, whenPill } from '~/lib/home-todo'
import { ADMIN, openView, serveApp, until } from './app'

const TODAY = isoDayInBerlin()
const inDays = (n: number) => addDays(TODAY, n)
const NO_ACTIONS: LoanActions = {
	approve: false,
	decline: false,
	handOver: false,
	return: false,
	cancel: false,
	changeDue: false,
}
const linked = (name: string, visible = true) => ({
	id: name,
	name,
	shortCode: null,
	typeIcon: null,
	visible,
})

function loan(
	name: string,
	status: LoanListRow['status'],
	actions: Partial<LoanActions> = {},
	more: Partial<LoanListRow> = {},
): LoanListRow {
	return {
		id: name,
		itemId: name,
		item: linked(name),
		status,
		quantity: 1,
		dueOn: null,
		overdue: !!more.dueOn && more.dueOn < TODAY,
		note: null,
		borrower: { kind: 'user', id: 'mara', name: 'Mara' },
		mine: false,
		requestedBy: null,
		createdAt: new Date(1000),
		outAt: null,
		actions: { ...NO_ACTIONS, ...actions },
		...more,
	}
}

const transfer = (name: string, createdAt: number): TransferListRow => ({
	id: name,
	itemId: name,
	item: linked(name),
	from: { kind: 'user', id: 'tom', name: 'Tom' },
	to: { kind: 'user', id: 'test', name: 'Test' },
	note: 'Mit Ladegerät',
	createdBy: { id: 'tom', name: 'Tom' },
	createdAt: new Date(createdAt),
	toMe: true,
	actions: { accept: true, decline: true, cancel: false, force: false },
})

const task = (name: string, dueOn: string, more: Partial<MaintenanceRow> = {}): MaintenanceRow => ({
	id: name,
	version: 1,
	title: 'Filter wechseln',
	every: 3,
	unit: 'months',
	dueOn,
	assigneeId: null,
	assignee: null,
	lastCompletedOn: null,
	item: { id: name, name, level: 'manage' },
	...more,
})

const date = (name: string, day: string): UpcomingDate => ({
	item: { id: name, name, typeIcon: null },
	field: 'warranty',
	label: 'Garantie bis',
	date: day,
})

const answer = { approve: true, decline: true }
const mine = { mine: true }
const names = (rows: { item: { name: string } }[]) => rows.map((r) => r.item.name)

test('rows: overdue, then what waits, then by date', () => {
	const rows = todoRows(
		{
			loans: {
				requests: [
					loan('Anfrage neu', 'requested', answer, { createdAt: new Date(3000) }),
					loan('Zusage alt', 'approved', { handOver: true }),
				],
				lentOut: [loan('Verliehen', 'out', { return: true }, { dueOn: inDays(-1) })],
				mine: [loan('Geliehen', 'out', {}, { ...mine, dueOn: inDays(3) })],
			},
			incoming: [transfer('Übergabe', 2000)],
			maintenance: [task('Heizung', inDays(-5)), task('Auto', inDays(0))],
			dates: [date('Fernseher', inDays(8)), date('Herd', inDays(1))],
		},
		TODAY,
	)
	expect(names(rows)).toEqual([
		'Heizung',
		'Verliehen',
		'Zusage alt',
		'Übergabe',
		'Anfrage neu',
		'Auto',
		'Herd',
		'Geliehen',
		'Fernseher',
	])
	expect(rows.map((r) => r.action?.kind)).toEqual([
		'complete',
		'return',
		'handOver',
		'answerTransfer',
		'answerLoan',
		'complete',
		undefined,
		undefined,
		undefined,
	])
	expect(rows[0]?.detail).toContain(messages.home_todo_unassigned)
	expect(rows[3]?.note).toBe('Mit Ladegerät')
})

test('rows: loans without a next step are left out, and none appears twice', () => {
	const twice = loan('Doppelt', 'out', { return: true }, { dueOn: inDays(0) })
	const rows = todoRows(
		{
			loans: {
				requests: [
					loan('Nicht meine Entscheidung', 'requested', { decline: true }),
					loan('Nicht verfügbar', 'approved', { decline: true }),
				],
				lentOut: [
					twice,
					loan('Ohne Datum', 'out', { return: true }),
					loan('Später', 'out', { return: true }, { dueOn: inDays(4) }),
				],
				mine: [
					{ ...twice, mine: true },
					loan('Eigene Anfrage', 'requested', { cancel: true }, mine),
					loan('Abholen', 'approved', { handOver: true }, mine),
				],
			},
		},
		TODAY,
	)
	expect(names(rows)).toEqual(['Abholen', 'Doppelt'])
	expect(rows[0]?.detail).toBe(messages.home_todo_loan_pick_up)
	expect(todoRows({}, TODAY)).toEqual([])
})

test('the pill says when, and marks a week as soon', () => {
	const pill = (n: number) => {
		const { label, tone } = whenPill(inDays(n), TODAY)
		return [label, tone]
	}
	expect(pill(-2)).toEqual(['2 Tage überfällig', 'destructive'])
	expect(pill(-1)).toEqual(['1 Tag überfällig', 'destructive'])
	expect(pill(0)).toEqual(['heute', 'warning'])
	expect(pill(1)).toEqual(['morgen', 'warning'])
	expect(pill(7)).toEqual(['in 7 Tagen', 'warning'])
	expect(pill(8)).toEqual(['in 8 Tagen', undefined])
})

const LONG = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenhalterung'
const stubs = {
	'loans.overview': {
		requests: [loan('Raclettegerät', 'requested', answer, { dueOn: inDays(9) })],
		lentOut: [loan('Stichsäge', 'out', { return: true }, { dueOn: inDays(-12) })],
		mine: [loan(LONG, 'approved', { handOver: true }, { ...mine, createdAt: new Date(3000) })],
	},
	'transfers.overview': { incoming: [transfer('Akkuschrauber', 2000)], outgoing: [] },
	'maintenance.open': [
		task('Heizung', inDays(4)),
		task('Dachrinne', inDays(5), { lastCompletedOn: TODAY }),
	],
	'reminders.upcoming': [
		date('Waschmaschine', inDays(15)),
		{ ...date('Fernseher', inDays(20)), label: 'Garantieverlängerung bis' },
	],
	'attachments.list': [],
	'loans.decline': { ok: true },
}
const ROWS = `[...document.querySelectorAll('[data-testid="todo"]')]`
const button = (label: string, item: string) =>
	`document.querySelector('[data-testid="todo-list"] button[aria-label="${label}: ${item}"]')`
const DIALOG = `document.querySelector('dialog:modal')`
const CALLS = `(() => {
	window.calls = []
	const send = window.fetch
	window.fetch = (url, init) => {
		window.calls.push(String(url).split('/').at(-1))
		return String(url).endsWith('loans.approve') ? new Promise(() => {}) : send(url, init)
	}
})()`

for (const size of [
	{ width: 360, height: 800, phone: true },
	{ width: 1200, height: 900 },
])
	test(`the list at ${size.width}px`, async () => {
		await using app = serveApp(ADMIN, stubs)
		await using view = await openView(size)
		await view.navigate(app.url('/'))
		await until(view, `${ROWS}.length === 6`)
		const fits = `document.documentElement.scrollWidth <= document.documentElement.clientWidth
			&& ${ROWS}.every((r) => [...r.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= innerWidth))`
		expect(await view.evaluate(fits)).toBe(true)
		const pills = `${ROWS}.map((r) => [r.querySelector('p').textContent, r.querySelector('.pill').textContent.trim()])`
		expect(await view.evaluate(pills)).toEqual([
			['Stichsäge', '12 Tage überfällig'],
			['Raclettegerät', messages.home_todo_requested],
			['Akkuschrauber', messages.home_todo_transfer],
			[LONG, messages.loans_status_approved],
			['Heizung', 'in 4 Tagen'],
			['Dachrinne', 'in 5 Tagen'],
		])
		expect(await view.evaluate(`${ROWS}[1].textContent`)).toContain(
			`Mara möchte das bis ${formatIsoDay(inDays(9))} ausleihen`,
		)
		// The one filled button of the page is "Gegenstand hinzufügen".
		expect(
			await view.evaluate(
				`${ROWS}.every((r) => [...r.querySelectorAll('.btn')].every((b) => b.matches('.btn-outline, .btn-ghost')))`,
			),
		).toBe(true)
		expect(
			await view.evaluate(
				`${button(messages.home_todo_done, 'Dachrinne, Filter wechseln')}.disabled`,
			),
		).toBe(true)
		if (process.env.SCREENSHOTS)
			await Bun.write(
				`${process.env.SCREENSHOTS}/home-${size.phone ? 'phone' : 'wide'}.png`,
				await view.screenshot(),
			)

		await view.evaluate(
			`[...document.querySelectorAll('[data-testid="todo-list"] button')].find((b) => b.textContent === '2 weitere anzeigen').click()`,
		)
		await until(view, `${ROWS}.length === 8`)
		expect(await view.evaluate(`${ROWS}[6].contains(document.activeElement)`)).toBe(true)

		if (size.phone) {
			await view.cdp('Emulation.setDeviceMetricsOverride', {
				width: 320,
				height: 800,
				deviceScaleFactor: 1,
				mobile: true,
			})
			await until(view, `innerWidth === 320`)
			expect(await view.evaluate(fits)).toBe(true)
		}

		// Declining asks first, and stays open while the answer is awaited.
		await view.evaluate(CALLS)
		await view.evaluate(`${button(messages.loans_action_decline, 'Raclettegerät')}.click()`)
		await until(view, `!!${DIALOG}`)
		expect(await view.evaluate(`${DIALOG}.textContent`)).toContain(
			'Die Anfrage von Mara ablehnen?',
		)
		expect(await view.evaluate(`window.calls`)).toEqual([])
		await view.evaluate(
			`[...${DIALOG}.querySelectorAll('button')].find((b) => b.textContent.trim() === '${messages.loans_action_decline}').click()`,
		)
		await until(view, `!${DIALOG}`)
		expect(await view.evaluate(`window.calls[0]`)).toBe('loans.decline')
		expect(
			await view.evaluate(
				`['reminders.upcoming', 'maintenance.open'].every((c) => window.calls.includes(c))`,
			),
		).toBe(true)

		await view.evaluate(
			`${button(messages.home_todo_done, 'Heizung, Filter wechseln')}.click()`,
		)
		await until(view, `!!${DIALOG}`)
		expect(await view.evaluate(`${DIALOG}.textContent`)).toContain(
			messages.maintenance_complete,
		)
		expect(await view.evaluate(`${ROWS}.length`)).toBe(8)
		await view.evaluate(
			`[...${DIALOG}.querySelectorAll('button')].find((b) => b.textContent.trim() === '${messages.common_cancel}').click()`,
		)
		await until(view, `!${DIALOG}`)

		// A second click while the first is on its way does nothing.
		const approve = button(messages.loans_action_approve, 'Raclettegerät')
		await view.evaluate(`window.calls = [], ${approve}.click(), ${approve}.click()`)
		await until(view, `${approve}.disabled`)
		expect(await view.evaluate(`window.calls`)).toEqual(['loans.approve'])
	}, 60_000)

test('nothing to do: no section; without the rights the other lists are not asked for', async () => {
	await using app = serveApp(
		{ ...ADMIN, admin: false, rights: { ...ADMIN.rights, items: 'none', map: 'none' } },
		{
			'maintenance.open': stubs['maintenance.open'],
			'reminders.upcoming': stubs['reminders.upcoming'],
		},
	)
	await using view = await openView({ width: 1200, height: 800 })
	await view.navigate(app.url('/'))
	await until(view, `!!document.querySelector('#home-recent')`)
	expect(await view.evaluate(`!!document.querySelector('[data-testid="todo-list"]')`)).toBe(false)
	expect(
		await view.evaluate(`performance.getEntriesByType('resource')
			.filter((e) => /maintenance\\.open|reminders\\.upcoming/.test(e.name)).length`),
	).toBe(0)
}, 60_000)
