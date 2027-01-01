import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { HistoryEntry, ItemDetail, ItemPage, StockPortion } from 'shared/src/items/types'
import { notificationText } from 'shared/src/notifications'
import { formatHistoryEntry } from '../src/lib/items/history-format'
import { defaultPortion, lowPortions, orderedPortions } from '../src/lib/items/portions'
import { ADMIN, openView, serveApp, until } from './app'

const portion = (
	userId: string | null,
	name: string,
	quantity: number,
	minQuantity: number | null = null,
): StockPortion => ({ userId, name, quantity, minQuantity })

const anna = portion('anna', 'Anna', 1, 4)
const shared = portion(null, '', 3, 5)
const own = portion(ADMIN.id, 'Test', 2)
const PORTIONS = [shared, anna, own]

const principals = {
	users: [
		{ id: ADMIN.id, displayName: 'Test', roleName: 'Admin', canOwn: true },
		{ id: 'anna', displayName: 'Anna', roleName: 'Mitglied', canOwn: true },
		{ id: 'ben', displayName: 'Ben', roleName: 'Mitglied', canOwn: true },
	],
}

function detail(portions: StockPortion[] | null) {
	return {
		item: {
			id: 'tabs',
			name: 'Spülmaschinentabs',
			typeId: 'consumable',
			version: 7,
			status: 'available',
			visibility: 'household',
			quantity: portions ? portions.reduce((a, p) => a + p.quantity, 0) : 6,
			unit: 'Stück',
			minQuantity: portions ? null : 8,
			level: 'edit',
			locationId: null,
			containerItemId: null,
			attributes: {},
		},
		type: {
			id: 'consumable',
			name: 'Verbrauchsmaterial',
			icon: null,
			tracking: 'stock',
			effectiveFields: [],
		},
		portions,
		path: [],
		tags: [],
		owner: { kind: 'household', id: null, name: 'Haushalt' },
		permissions: { canEdit: true, canUse: true },
		references: { users: {}, items: {} },
		hiddenReferences: {},
		contentsCount: 0,
	} as unknown as ItemDetail
}

const answers = (portions: StockPortion[] | null) => ({
	'items.get': detail(portions),
	'attachments.list': { attachments: [] },
	'loans.forItem': { open: [], canCheckout: false, canRequest: false },
	'transfers.forItem': null,
	'relations.list': { relations: [] },
	'maintenance.list': { tasks: [], history: [], editors: [] },
	'sites.forItem': [],
	'history.forItem': {
		entries: [],
		names: { users: {}, items: {}, locations: {} },
		nextCursor: null,
	},
	'items.principals': principals,
	'itemTypes.list': [],
	'stock.adjust': { quantity: 1, version: 8, lowStock: false },
	'stock.split': { version: 8 },
	'items.update': { version: 8 },
})

const control = `document.querySelector('[data-testid="stock-control"]')`
const dialog = `document.querySelector('dialog:modal')`
const clickText = (scope: string, text: string) =>
	`[...${scope}.querySelectorAll('button')].find((e) => e.textContent.trim() === ${JSON.stringify(text)}).click()`
const fill = (id: string, value: string) => `(() => {
	const el = document.getElementById(${JSON.stringify(id)})
	el.value = ${JSON.stringify(value)}
	el.dispatchEvent(new Event('input', { bubbles: true }))
})()`
const value = (id: string) => `document.getElementById(${JSON.stringify(id)}).value`
const save = `${dialog}.querySelector('button[type="submit"]').click()`
const inputs = (app: ReturnType<typeof serveApp>, name: string) =>
	app.calls.filter((c) => c.name === name).map((c) => c.input)

async function openItem(portions: StockPortion[] | null, width = 1200) {
	const app = serveApp(ADMIN, answers(portions))
	const view = await openView({ width, height: 900, phone: width < 768 })
	await view.navigate(app.url('/items/tabs'))
	await until(view, `!!${control}`)
	return {
		app,
		view,
		async [Symbol.asyncDispose]() {
			await view[Symbol.asyncDispose]()
			await app[Symbol.asyncDispose]()
		},
	}
}

test('own portion first, then shared, then the others; others never make it low', () => {
	expect(orderedPortions(PORTIONS, ADMIN.id)).toEqual([own, shared, anna])
	expect(defaultPortion(PORTIONS, ADMIN.id)).toBe(own)
	expect(defaultPortion(PORTIONS, 'ben')).toBe(shared)
	expect(defaultPortion([anna], 'ben')).toBeUndefined()
	expect(lowPortions(PORTIONS, ADMIN.id)).toEqual([shared])
	expect(lowPortions(PORTIONS, 'anna')).toEqual([anna, shared])
})

test('history and notification name whose stock it was', () => {
	const ctx = { names: { users: { anna: 'Anna' }, items: {}, locations: {} }, fields: [] }
	const entry = (action: string, diff: object) =>
		formatHistoryEntry({ action, diff } as unknown as HistoryEntry, ctx)
	const adjusted = entry('item.stock_adjusted', {
		portion: null,
		reason: 'used',
		quantity: { from: 3, to: 2 },
	})
	expect(adjusted.summary).toBe(
		`${messages.stock_portion_shared} · ${messages.stock_reason_used}`,
	)
	expect(adjusted.lines).toHaveLength(1)
	const split = entry('item.stock_split', {
		portions: {
			from: [],
			to: [
				{ userId: null, quantity: 3, minQuantity: 5 },
				{ userId: 'anna', quantity: 1, minQuantity: null },
			],
		},
	})
	expect(split.summary).toBe(messages.item_history_split_started)
	expect(split.lines.map((l) => [l.label, l.from, l.to])).toEqual([
		[messages.stock_portion_shared, '—', '3, mindestens 5'],
		['Anna', '—', '1'],
	])
	const text = (p: string | null) =>
		notificationText({
			kind: 'stock.low',
			item: null,
			payload: { quantity: 1, minQuantity: 2, unit: null, portion: p },
		})
	expect(text('anna')).toContain('in deinem Anteil')
	expect(text(null)).not.toContain('in deinem Anteil')
})

test('split stock: order, -1 on the own portion, dialog sends the chosen portion', async () => {
	await using page = await openItem(PORTIONS)
	const { app, view } = page
	const labels = `[...${control}.querySelectorAll('li .label-text')].map((e) => e.textContent)`
	expect(await view.evaluate(labels)).toEqual([
		messages.stock_portion_me,
		messages.stock_portion_shared,
		'Anna',
	])
	expect(await view.evaluate(`${control}.innerText`)).toContain('Zusammen: 6 Stück')
	// Anna's minimum shows, with its pill; only the target row has −1 / +1.
	expect(
		await view.evaluate(`${control}.querySelectorAll('li .pill, li [class*="pill"]').length`),
	).toBeGreaterThan(0)
	expect(
		await view.evaluate(
			`${control}.querySelectorAll('button[aria-label*="entnehmen"]').length`,
		),
	).toBe(1)

	await view.evaluate(`${control}.querySelector('li button[aria-label*="entnehmen"]').click()`)
	while (!inputs(app, 'stock.adjust').length) await Bun.sleep(50)
	expect(inputs(app, 'stock.adjust')).toEqual([
		{ id: 'tabs', delta: -1, reason: 'used', portion: ADMIN.id },
	])

	await view.evaluate(clickText(control, messages.stock_adjust))
	await until(view, `!!${dialog}`)
	const chosen = `${dialog}.querySelector('input[name="stock-portion"]:checked').value`
	expect(await view.evaluate(chosen)).toBe(ADMIN.id)
	expect(await view.evaluate(`${dialog}.innerText`)).toContain('Jetzt: 2 Stück')
	await view.evaluate(
		`${dialog}.querySelector('input[name="stock-portion"][value="shared"]').click()`,
	)
	await until(view, `${dialog}.innerText.includes('Jetzt: 3 Stück')`)
	await view.evaluate(fill('stock-amount', '1,5'))
	await view.evaluate(save)
	await until(view, `!${dialog}`)
	expect(inputs(app, 'stock.adjust').at(-1)).toMatchObject({ delta: -1.5, portion: null })
}, 60000)

test('a dialog stays modal while the item page reloads its data', async () => {
	await using page = await openItem(PORTIONS)
	const { app, view } = page
	// Notices every time the page leaves the document, however briefly.
	await view.evaluate(`(() => {
		window.detached = 0
		const page = document.querySelector('.item-detail')
		new MutationObserver(() => { if (!page.isConnected) window.detached++ })
			.observe(document.body, { childList: true, subtree: true })
	})()`)
	await view.evaluate(clickText(control, messages.stock_split_change))
	await until(view, `!!${dialog}`)
	await view.evaluate(fill(`split-${ADMIN.id}-quantity`, '7'))
	// Back in the tab an hour later: everything is stale.
	const reloaded = [
		'items.get',
		'attachments.list',
		'loans.forItem',
		'transfers.forItem',
		'relations.list',
		'maintenance.list',
		'sites.forItem',
		'items.principals',
	]
	const before = reloaded.map((name) => inputs(app, name).length)
	await view.evaluate(`(() => {
		const now = Date.now
		Date.now = () => now() + 3_600_000
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
	})()`)
	const end = Date.now() + 10_000
	while (reloaded.some((name, i) => inputs(app, name).length <= before[i]!)) {
		if (Date.now() > end) throw new Error('not everything was reloaded')
		await Bun.sleep(50)
	}
	await Bun.sleep(300)
	expect(await view.evaluate('window.detached')).toBe(0)
	expect(await view.evaluate(`!!${dialog}`)).toBe(true)
	expect(await view.evaluate(value(`split-${ADMIN.id}-quantity`))).toBe('7')
}, 60000)

test('splitting: prefill, validation, removal moves stock to the shared portion', async () => {
	await using page = await openItem(null)
	const { app, view } = page
	await view.evaluate(clickText(control, messages.stock_split_start))
	await until(view, `!!${dialog}`)
	expect(await view.evaluate(value('split-shared-quantity'))).toBe('6')
	expect(await view.evaluate(value('split-shared-minQuantity'))).toBe('8')
	expect(await view.evaluate(value(`split-${ADMIN.id}-quantity`))).toBe('0')

	await view.evaluate(fill(`split-${ADMIN.id}-quantity`, 'viel'))
	await view.evaluate(save)
	await until(view, `!!document.getElementById('split-${ADMIN.id}-quantity-error')`)
	expect(await view.evaluate(`document.activeElement.id`)).toBe(`split-${ADMIN.id}-quantity`)
	expect(inputs(app, 'stock.split')).toEqual([])

	await view.evaluate(fill(`split-${ADMIN.id}-quantity`, '2,5'))
	expect(await view.evaluate(`${dialog}.innerText`)).toContain('Zusammen: 8,5 Stück')
	// The shared portion still holds stock and cannot be removed.
	const remove = (name: string) =>
		`${dialog}.querySelector('button[aria-label="${messages.common_remove_named.replace('{label}', name)}"]')`
	expect(await view.evaluate(`${remove(messages.stock_portion_shared)}.disabled`)).toBe(true)
	await view.evaluate(`${remove(messages.stock_portion_me)}.click()`)
	expect(await view.evaluate(value('split-shared-quantity'))).toBe('8,5')
	// The last portion has no remove button.
	expect(await view.evaluate(`!!${remove(messages.stock_portion_shared)}`)).toBe(false)
	await view.evaluate(save)
	await until(view, `!${dialog}`)
	expect(inputs(app, 'stock.split')).toEqual([
		{ id: 'tabs', version: 7, portions: [{ userId: null, quantity: 8.5, minQuantity: 8 }] },
	])
}, 60000)

test('ending the split asks first and sends an empty list', async () => {
	await using page = await openItem(PORTIONS)
	const { app, view } = page
	await view.evaluate(clickText(control, messages.stock_split_change))
	await until(view, `!!${dialog}`)
	await view.evaluate(clickText(dialog, messages.stock_split_end))
	await until(view, `!!document.querySelector('dialog[role="alertdialog"]:modal')`)
	const confirm = `document.querySelector('dialog[role="alertdialog"]')`
	expect(await view.evaluate(`${confirm}.innerText`)).toContain('6 Stück')
	expect(inputs(app, 'stock.split')).toEqual([])
	await view.evaluate(clickText(confirm, messages.stock_split_end))
	await until(view, `!${dialog}`)
	expect(inputs(app, 'stock.split')).toEqual([{ id: 'tabs', version: 7, portions: [] }])
}, 60000)

test('the edit form of a split item has no quantity and minimum and sends none', async () => {
	await using app = serveApp(ADMIN, answers(PORTIONS))
	await using view = await openView({ width: 1200, height: 900 })
	await view.navigate(app.url('/items/tabs/edit'))
	await until(view, `!!document.getElementById('edit-unit')`)
	expect(await view.evaluate(`!!document.getElementById('edit-quantity')`)).toBe(false)
	expect(await view.evaluate(`!!document.getElementById('edit-minQuantity')`)).toBe(false)
	expect(await view.evaluate(`document.body.innerText`)).toContain(
		messages.item_split_fields_hint,
	)
	await view.evaluate(`document.querySelector('form button[type="submit"]').click()`)
	await until(view, `location.pathname === '/items/tabs'`)
	const [sent] = inputs(app, 'items.update') as Record<string, unknown>[]
	expect(sent).toMatchObject({ id: 'tabs', unit: 'Stück' })
	expect(Object.keys(sent!)).not.toContain('quantity')
	expect(Object.keys(sent!)).not.toContain('minQuantity')
}, 60000)

test('a low split row names the portion and preselects it for restocking', async () => {
	const mine = portion(ADMIN.id, 'Test', 5)
	const row = {
		...detail([shared, mine]).item,
		portions: [shared, mine],
		lowStock: true,
		tags: [],
		photoId: null,
		locationName: null,
		typeName: 'Verbrauchsmaterial',
		typeIcon: null,
		ownerKind: 'household',
		ownerId: null,
		owner: { kind: 'household', id: null, name: 'Haushalt' },
		gone: false,
		level: 'use',
	}
	const list = { items: [row], nextCursor: null, total: 1, sort: 'name_asc', mode: 'all' }
	await using app = serveApp(ADMIN, {
		...answers(null),
		'search.items': list as unknown as ItemPage,
	})
	await using view = await openView({ width: 360, height: 800, phone: true })
	await view.navigate(app.url('/'))
	const section = `document.querySelector('[data-testid="low-stock"]')`
	await until(view, `!!${section}?.querySelector('li button')`)
	const text = await view.evaluate(`${section}.innerText`)
	expect(text).toContain('Gemeinsam: noch 3 Stück')
	expect(text).toContain('mindestens 5')
	expect(text).not.toContain('Ich:')
	await view.evaluate(`${section}.querySelector('li button').click()`)
	await until(view, `!!${dialog}`)
	expect(
		await view.evaluate(`${dialog}.querySelector('input[name="stock-portion"]:checked').value`),
	).toBe('shared')
	await view.evaluate(fill('stock-amount', '4'))
	await view.evaluate(save)
	await until(view, `!${dialog}`)
	expect(inputs(app, 'stock.adjust')).toMatchObject([{ delta: 4, portion: null }])
}, 60000)
