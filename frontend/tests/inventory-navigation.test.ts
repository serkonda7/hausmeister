import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const type = { id: 'tool', name: 'Werkzeug', parentId: null, children: [] }
const location = { id: 'garage', name: 'Garage', parentId: null, children: [] }
const data = {
	'search.facets': {
		types: [{ ...type, total: 0 }],
		locations: [{ ...location, total: 0 }],
		owners: [],
		statuses: [],
		tags: [],
		priceAvailable: true,
		attributes: [
			{
				key: 'bought',
				label: 'Kaufdatum',
				kind: 'date',
				range: { min: '2020-01-01', max: '2024-01-01' },
			},
		],
	},
	'itemTypes.list': [type],
	'itemTypes.get': { ...type, effectiveFields: [] },
	'items.fieldSuggestions': {},
	'locations.list': [location],
	'items.principals': { users: [] },
	'tags.list': [],
}

for (const width of [320, 1280]) {
	test(`inventory filters survive a trip to new item at ${width}px`, async () => {
		await using app = serveApp(ADMIN, data)
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/items?type=tool&loc=garage&view=grid&low=true'))
		const add = `document.querySelector('.items-index a[href^="/items/new"]')`
		await until(view, `!!${add}`)
		const original = await view.evaluate('location.href')
		expect(
			await view.evaluate(
				'document.documentElement.scrollWidth <= document.documentElement.clientWidth',
			),
		).toBe(true)
		await view.evaluate(
			`[...document.querySelectorAll('.items-index button')].find(b => b.textContent.trim().startsWith('${messages.items_filter_button} (')).click()`,
		)
		await until(view, `!!document.querySelector('dialog:modal #filter-type')`)
		expect(
			await view.evaluate(
				`[...document.querySelectorAll('dialog:modal .inline-fields')].some(e => e.scrollWidth <= e.clientWidth)`,
			),
		).toBe(true)
		await view.evaluate(`document.querySelector('dialog:modal').requestClose()`)
		await until(view, `!document.querySelector('dialog:modal')`)
		await view.evaluate(`${add}.click()`)
		await until(view, `!!document.querySelector('.new-item .save-bar')`)
		expect(
			await view.evaluate('Object.fromEntries(new URLSearchParams(location.search))'),
		).toEqual({ type: 'tool', loc: 'garage' })
		await view.evaluate(
			`[...document.querySelectorAll('.save-bar button')].find(b => b.textContent.trim() === '${messages.common_cancel}').click()`,
		)
		await until(view, `!!${add}`)
		expect(await view.evaluate('location.href')).toBe(original)
	}, 60_000)
}

test('applying saved filters replaces previous filters and keeps the inventory view', async () => {
	await using app = serveApp(ADMIN, {
		...data,
		'savedFilters.list': [{ name: 'Werkstatt', values: { type: 'tool', loc: 'garage' } }],
	})
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/items?view=grid&low=true&sort=created_desc'))
	const saved = `document.querySelector('.items-index [aria-label="${messages.filter_table_saved}"]')`
	await until(view, `!!${saved}`)
	await view.evaluate(`${saved}.click()`)
	const preset = `document.querySelector('dialog:modal button[title="Werkstatt"]')`
	await until(view, `!!${preset}`)
	await view.evaluate(`${preset}.click()`)
	await until(
		view,
		`!document.querySelector('dialog:modal') && location.search.includes('type=tool')`,
	)
	expect(await view.evaluate('Object.fromEntries(new URLSearchParams(location.search))')).toEqual(
		{
			type: 'tool',
			loc: 'garage',
			view: 'grid',
			sort: 'created_desc',
		},
	)
}, 60_000)

for (const width of [360, 1280]) {
	test(`bulk selection starts empty and resets after closing at ${width}px`, async () => {
		const items = ['A', 'B'].map((id) => ({
			id,
			name: id,
			typeName: type.name,
			status: 'available',
			quantity: 1,
			level: 'edit',
			owner: { name: 'Test' },
			tags: [],
		}))
		await using app = serveApp(ADMIN, {
			...data,
			'search.items': { items, total: items.length, nextCursor: null },
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/items?view=grid'))
		const start = 'document.querySelector(".result-count button[aria-pressed]")'
		await until(view, `!!${start}`)
		const checked = "document.querySelectorAll('.item-selectable input:checked').length"
		await view.evaluate(`${start}.click()`)
		expect(await view.evaluate(checked)).toBe(0)
		await view.evaluate("document.querySelector('.item-selectable input').click()")
		expect(await view.evaluate(checked)).toBe(1)
		const click = (text: string) =>
			view.evaluate(
				`[...document.querySelectorAll('.selection-bar button')].find(b => b.textContent.trim() === '${text}').click()`,
			)
		await click(messages.items_bulk_select_all)
		expect(await view.evaluate(checked)).toBe(2)
		await click(messages.items_bulk_done)
		await view.evaluate(`${start}.click()`)
		expect(await view.evaluate(checked)).toBe(0)
	}, 60_000)
}
