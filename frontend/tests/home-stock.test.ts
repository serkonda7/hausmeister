import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { ItemListRow, ItemPage } from 'shared/src/items/types'
import { ADMIN, openView, serveApp, until } from './app'

const LONG = 'Spülmaschinentabs für die große Küche mit extra langem Namen'

const row: ItemListRow = {
	id: 'tabs',
	name: LONG,
	shortCode: 'AAAA',
	typeId: 'type',
	typeName: 'Verbrauchsmaterial',
	typeIcon: null,
	status: 'available',
	ownerKind: 'household',
	ownerId: null,
	owner: { kind: 'household', id: null, name: 'Haushalt' },
	visibility: 'household',
	locationId: 'kitchen',
	locationName: 'Küche, Unterschrank links neben der Spülmaschine',
	containerItemId: null,
	quantity: 2.5,
	unit: 'Großpackungen',
	minQuantity: 20,
	createdAt: new Date(0),
	updatedAt: new Date(0),
	version: 1,
	gone: false,
	lowStock: true,
	portions: null,
	tags: [],
	photoId: null,
	level: 'use',
}

const page: ItemPage = {
	items: [
		row,
		{ ...row, id: 'batteries', name: 'AA-Batterien', quantity: 0, unit: null, level: 'view' },
	],
	nextCursor: null,
	total: 9,
	sort: 'name_asc',
	mode: 'all',
}

const section = `document.querySelector('[data-testid="low-stock"]')`
const button = (name: string) =>
	`${section}.querySelector('button[aria-label="${messages.home_stock_restock.replace('{name}', name)}"]')`

test.each([320, 360, 1200])(
	'low stock on the start page at %ipx',
	async (width) => {
		await using app = serveApp(ADMIN, { 'search.items': page })
		await using view = await openView({ width, height: 800, phone: width < 768 })
		await view.navigate(app.url('/'))
		await until(view, `${section}?.querySelectorAll('li').length === 2`)

		const text = await view.evaluate(`${section}.innerText`)
		expect(text).toContain(`${messages.home_low_stock} (9)`)
		expect(text).toContain('noch 2,5 Großpackungen')
		expect(text).toContain('mindestens 20')
		expect(await view.evaluate(`!!${section}.querySelector('a[href="/items?low=true"]')`)).toBe(
			true,
		)
		expect(await view.evaluate(`!!${section}.querySelector('a button, button a')`)).toBe(false)
		expect(await view.evaluate(`!!${button('AA-Batterien')}`)).toBe(false)
		expect(
			await view.evaluate(`document.documentElement.scrollWidth - innerWidth`),
		).toBeLessThanOrEqual(0)
		expect(
			await view.evaluate(
				`[...${section}.querySelectorAll('li, li *')].every((e) => e.getBoundingClientRect().right <= innerWidth)`,
			),
		).toBe(true)

		await view.evaluate(`${button(LONG)}.click()`)
		await until(view, `!!document.querySelector('dialog:modal')`)
		expect(
			await view.evaluate(
				`document.querySelector('dialog:modal input[name="stock-reason"]:checked').value`,
			),
		).toBe('restocked')
		expect(await view.evaluate(`document.activeElement.id`)).toBe('stock-amount')
		// The preselected reason is not an unsaved change: closing asks nothing.
		await view.evaluate(
			`[...document.querySelectorAll('dialog:modal button')].find((e) => e.textContent.trim() === '${messages.common_cancel}').click()`,
		)
		await until(view, `!document.querySelector('dialog:modal')`)
	},
	60000,
)

test('a restocked item leaves the list', async () => {
	const answer = { ...page, items: [row], total: 1 }
	await using app = serveApp(ADMIN, {
		'search.items': answer,
		'stock.adjust': { quantity: 30, lowStock: false },
	})
	await using view = await openView({ width: 360, height: 800, phone: true })
	await view.navigate(app.url('/'))
	await until(view, `!!${section} && !!${button(LONG)}`)
	await view.evaluate(`${button(LONG)}.click()`)
	await until(view, `document.activeElement.id === 'stock-amount'`)
	await view.type('27,5')
	// The stub serializes this object on every call: the next one finds nothing low.
	answer.items = []
	answer.total = 0
	await view.evaluate(`document.querySelector('dialog:modal button[type="submit"]').click()`)
	await until(view, `!document.querySelector('dialog') && !${section}`)
	expect(await view.evaluate(`document.body.innerText`)).toContain(messages.stock_saved)
}, 60000)

test('the restock dialog stays modal while the start page reloads', async () => {
	await using app = serveApp(ADMIN, { 'search.items': page })
	await using view = await openView({ width: 1200, height: 800 })
	await view.navigate(app.url('/'))
	await until(view, `!!${section} && !!${button(LONG)}`)
	await view.evaluate(`${button(LONG)}.click()`)
	await until(view, `!!document.querySelector('dialog:modal')`)
	const names = ['search.items', 'loans.overview', 'transfers.overview', 'maintenance.open']
	const count = (name: string) => app.calls.filter((c) => c.name === name).length
	const before = names.map(count)
	await view.evaluate(`(() => {
		const now = Date.now
		Date.now = () => now() + 3_600_000
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
	})()`)
	const end = Date.now() + 10_000
	while (names.some((name, i) => count(name) <= before[i]!)) {
		if (Date.now() > end) throw new Error('not everything was reloaded')
		await Bun.sleep(50)
	}
	await Bun.sleep(300)
	expect(await view.evaluate(`!!document.querySelector('dialog:modal')`)).toBe(true)
}, 60000)
