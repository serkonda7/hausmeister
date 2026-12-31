// The items list's saved filters: what they store and restore (src/lib/items/filter-presets.ts), and the dialog in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { SavedFilter } from 'shared/src/saved-filters'
import {
	dropOutdated,
	fromPresetValues,
	samePreset,
	toPresetValues,
} from '../src/lib/items/filter-presets'
import type { ItemsSearch } from '../src/lib/items/list-search'
import { ADMIN, openFilters, openView, pickSavedFilter, serveApp, until } from './app'

const FULL: ItemsSearch = {
	q: '12',
	type: 'tool',
	owner: ['household', 'user:u1'],
	loc: 'garage',
	status: ['available'],
	tag: ['t1', 't2'],
	mine: true,
	low: true,
	upcomingDates: true,
	pmin: 0,
	pmax: 12.5,
	attr: [
		{ key: 'power', min: 5, max: 10 },
		{ key: 'size', values: ['5', 5, true] },
		{ key: 'bought', min: '2026-01-01' },
	],
}

test('a preset keeps every filter and its value types, but not sorting and view', () => {
	const values = toPresetValues({ ...FULL, sort: 'updated_desc', view: 'list' })
	for (const v of Object.values(values).flat()) expect(v).toBeString()
	expect(fromPresetValues(JSON.parse(JSON.stringify(values)))).toEqual(FULL)
	for (const s of [{ gone: true }, { unplaced: true }])
		expect(fromPresetValues(toPresetValues(s))).toEqual(s)
})

test('invalid stored values are dropped', () => {
	expect(
		fromPresetValues({
			type: 'tool',
			status: ['nonsense'],
			owner: 'someone',
			pmin: '-3',
			sort: 'updated_desc',
			unknown: 'x',
			attr: [
				'{',
				'null',
				'{"key":"Bad Key","min":1}',
				'{"key":"a","min":"x"}',
				'{"key":"b","min":1}',
			],
		}),
	).toEqual({ type: 'tool', attr: [{ key: 'b', min: 1 }] })
	expect(fromPresetValues({ attr: ['{"key":"b","min":1}'] })).toEqual({})
})

test('the applied preset is recognised whatever the order, sorting and view', () => {
	expect(samePreset(FULL, { ...FULL, tag: ['t2', 't1'], sort: 'name_desc', view: 'grid' })).toBe(
		true,
	)
	expect(samePreset(FULL, { ...FULL, tag: ['t1'] })).toBe(false)
})

test('filters on deleted or hidden fields and deleted types are left out', () => {
	const fields = [{ key: 'power' }, { key: 'size', hidden: true }]
	expect(dropOutdated(FULL, fields)).toEqual({
		...FULL,
		attr: [{ key: 'power', min: 5, max: 10 }],
	})
	const { type: _type, attr: _attr, ...rest } = FULL
	expect(dropOutdated(FULL, null)).toEqual(rest)
})

const SAVED: SavedFilter[] = [
	{
		name: 'Akku',
		values: {
			type: 'tool',
			attr: ['{"key":"power","min":5}', '{"key":"deleted","values":["x"]}'],
		},
	},
	{ name: 'Garage', values: { loc: 'garage', low: 'true' } },
]
const button = (text: string) =>
	`[...document.querySelectorAll('dialog:modal button')].find((b) => b.textContent.trim() === '${text}')`

for (const width of [360, 1280]) {
	test(`saved filters are applied, saved and deleted at ${width}px`, async () => {
		// The server's list; the stub answers with its current content.
		const saved = structuredClone(SAVED)
		await using app = serveApp(ADMIN, {
			'savedFilters.list': saved,
			'savedFilters.save': { ok: true },
			'savedFilters.delete': { ok: true },
			'itemTypes.get': { id: 'tool', name: 'Werkzeug', effectiveFields: [{ key: 'power' }] },
		})
		await using view = await openView({ width, height: 800, phone: width < 600 })
		await view.navigate(app.url('/items?sort=updated_desc'))
		await openFilters(view)
		// Records what the page sends.
		await view.evaluate(`(() => {
			const send = window.fetch
			window.sent = []
			window.fetch = (url, init) => {
				if (/savedFilters\\.(save|delete)/.test(url)) window.sent.push(init.body)
				return send(url, init)
			}
		})()`)

		const name = `document.querySelector('#filter-save')`
		const field = `document.querySelector('#filter-saved')`
		expect(await view.evaluate(`${name}.disabled`)).toBe(true)
		await pickSavedFilter(view, 'Akku')
		// The deleted field is left out, the sorting stays.
		await until(view, `new URLSearchParams(location.search).get('type') === 'tool'`)
		const params = `Object.fromEntries(new URLSearchParams(location.search))`
		expect(await view.evaluate(params)).toEqual({
			type: 'tool',
			sort: 'updated_desc',
			attr: '[{"key":"power","min":5}]',
		})
		await until(view, `!!document.querySelector('.toast')`)

		// The dialog stays, shows what was applied and offers to replace it.
		await until(view, `${field}.value === 'Akku' && ${name}.value === 'Akku'`)
		const submit = `document.querySelector('dialog:modal button[type="submit"]')`
		expect(await view.evaluate(`${submit}.disabled`)).toBe(false)
		expect(
			await view.evaluate(
				`(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)(document.querySelector('dialog:modal .inline-fields'))`,
			),
		).toBe(true)

		await view.evaluate(`${name}.select()`)
		await view.click('#filter-save')
		await view.evaluate(`${name}.select()`)
		await view.type('Neu')
		saved.push({ name: 'Neu', values: { type: 'tool', attr: ['{"key":"power","min":5}'] } })
		await view.evaluate(`${submit}.click()`)
		await until(view, `${field}.value === 'Neu' && ${submit}.disabled`)
		expect(JSON.parse(await view.evaluate(`window.sent[0]`))).toEqual({
			table: 'items',
			...saved[2],
		})

		await pickSavedFilter(view, 'Garage')
		const remove = messages.items_presets_delete.replace('{name}', 'Garage')
		const trash = `document.querySelector('[aria-label="${remove}"]')`
		await until(view, `!!${trash}`)
		await view.evaluate(`${trash}.click()`)
		await until(view, `!!${button(messages.filter_table_saved_delete)}`)
		saved.splice(1, 1)
		await view.evaluate(`${button(messages.filter_table_saved_delete)}.click()`)
		await until(view, `!${trash} && ${field}.value === ''`)
		expect(JSON.parse(await view.evaluate(`window.sent[1]`))).toEqual({
			table: 'items',
			name: 'Garage',
		})
	}, 60_000)
}
