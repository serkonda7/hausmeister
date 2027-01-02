// The radius around an entry, the saved filters and the rows' map links of the list of
// entries: the URL rules (src/lib/sites) and the page in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { MapPinRow } from 'shared/src/map-pins/types'
import type { SavedFilter } from 'shared/src/saved-filters'
import type { SiteListRow } from 'shared/src/sites/types'
import { fromSiteValues, toSiteValues } from '../src/lib/sites/filter-presets'
import {
	filterPins,
	filterSites,
	isNarrowed,
	NO_FILTERS,
	parseMapSearch,
	patchSiteSearch,
} from '../src/lib/sites/list-search'
import { fromTableValues, isInvalidRadius, toTableValues } from '../src/lib/sites/table-filters'
import { keepMissing } from '../src/lib/table-columns'
import { ADMIN, openView, serveApp, until } from './app'

const site = (n: number, name: string): SiteListRow => ({
	id: `01900000-0000-7000-8000-00000000001${n}`,
	name,
	aliases: null,
	coverPhotoId: null,
	category: 'mill',
	// About 11 km apart per step.
	lat: 48 + n / 10,
	lng: 11,
	summary: null,
	condition: null,
	access: null,
	usage: null,
	hazards: [],
	unconfirmed: false,
	updatedAt: new Date(0),
})
const MILL = site(1, 'Alte Mühle')
const CASTLE = site(2, 'Burg Fels')
const PIN: MapPinRow = {
	id: '01900000-0000-7000-8000-000000000001',
	name: 'Oma',
	icon: 'home',
	lat: 48,
	lng: 11,
	location: null,
	version: 1,
	updatedAt: new Date(0),
}
const DATA = { 'sites.list': [MILL, CASTLE], 'mapPins.list': [PIN], 'sites.search': [] }

test('the radius needs a reference, and so does sorting by distance', () => {
	expect(parseMapSearch({ radius: 5, sort: 'distance' })).toEqual({})
	expect(parseMapSearch({ near: 'a', sort: 'distance' })).toEqual({
		near: 'a',
		radius: 10,
		sort: 'distance',
	})
	for (const radius of [0, -1, 1001, 'x', ''])
		expect(parseMapSearch({ near: 'a', radius }).radius).toBe(10)
	for (const radius of [2.5, '2.5', '2,5'])
		expect(parseMapSearch({ near: 'a', radius }).radius).toBe(2.5)
	const without = patchSiteSearch({ near: 'a', radius: 5, sort: 'distance' }, { near: undefined })
	expect(JSON.parse(JSON.stringify(without))).toEqual({})
})

test('saved values keep the filters, not sorting and selection', () => {
	const filters = {
		q: '12',
		cat: ['mill' as const, 'pin' as const],
		check: ['unconfirmed' as const],
		near: 'a',
		radius: 2.5,
	}
	const values = toSiteValues({ ...filters, sort: 'updated', site: 'b' } as never)
	expect(values).toEqual({
		q: '12',
		cat: ['mill', 'pin'],
		check: ['unconfirmed'],
		near: 'a',
		radius: '2.5',
	})
	expect(JSON.parse(JSON.stringify(fromSiteValues(values)))).toEqual(filters)
	expect(
		JSON.parse(JSON.stringify(fromSiteValues({ cat: 'nonsense', radius: '5', sort: 'x' }))),
	).toEqual({})
})

test('usage and hazards keep the sites with any of the picked ones, and no pins', () => {
	const vacant: SiteListRow = { ...MILL, usage: 'vacant', hazards: ['collapse', 'fall'] }
	const used: SiteListRow = { ...CASTLE, usage: 'in_use', hazards: ['munitions'] }
	const unknown = site(3, 'Chausseehaus')
	const ids = (raw: Record<string, unknown>) =>
		filterSites([vacant, used, unknown], parseMapSearch(raw), (s) => s.name).map((s) => s.name)
	expect(ids({ usage: ['vacant'] })).toEqual(['Alte Mühle'])
	expect(ids({ usage: ['vacant', 'in_use'] })).toEqual(['Alte Mühle', 'Burg Fels'])
	expect(ids({ hazard: ['fall', 'pollutants'] })).toEqual(['Alte Mühle'])
	expect(ids({ hazard: ['fall', 'munitions'] })).toEqual(['Alte Mühle', 'Burg Fels'])
	for (const search of [
		parseMapSearch({ usage: 'vacant' }),
		parseMapSearch({ hazard: 'fall' }),
	]) {
		expect(isNarrowed(search)).toBe(true)
		expect(filterPins([PIN], search, (p) => p.name)).toEqual([])
	}
	expect(isNarrowed(parseMapSearch({ usage: 'x', hazard: [] }))).toBe(false)

	const filters = { usage: ['vacant' as const], hazard: ['collapse' as const, 'fall' as const] }
	const values = toSiteValues(filters)
	expect(values).toEqual({ usage: ['vacant'], hazard: ['collapse', 'fall'] })
	expect(fromSiteValues(values)).toEqual({ ...NO_FILTERS, ...filters })
	expect(fromTableValues(toTableValues(filters))).toEqual({ ...NO_FILTERS, ...filters })
})

test('the table has the radius as German text', () => {
	const search = { cat: ['mill' as const], near: 'a', radius: 2.5 }
	const values = toTableValues(search)
	expect(values).toEqual({ cat: ['mill'], near: 'a', radius: '2,5' })
	expect(JSON.parse(JSON.stringify(fromTableValues(values)))).toEqual(search)
	expect(fromTableValues({ near: 'a' })).toMatchObject({ near: 'a', radius: 10 })
	expect(fromTableValues({ radius: '5' })).toMatchObject({ near: undefined, radius: undefined })
	for (const radius of ['zwölf', '0', '1001']) expect(isInvalidRadius(radius)).toBe(true)
	for (const radius of [undefined, '2,5', '1000']) expect(isInvalidRadius(radius)).toBe(false)
})

test('the direction is only kept if it is not the usual one', () => {
	expect(parseMapSearch({ sort: 'updated', dir: 'asc' })).toEqual({ sort: 'updated', dir: 'asc' })
	expect(parseMapSearch({ sort: 'updated', dir: 'desc' })).toEqual({ sort: 'updated' })
	expect(parseMapSearch({ dir: 'desc' })).toEqual({ dir: 'desc' })
	expect(parseMapSearch({ sort: 'distance', dir: 'desc' })).toEqual({})
})

const NAMES = `[...document.querySelectorAll('.sitelist-name > .medium')].map((e) => e.textContent).join()`
const PARAMS = `Object.fromEntries(new URLSearchParams(location.search))`
const PILLS = `[...document.querySelectorAll('.filter-table-pill:not(.filter-table-pill-clear)')].map((e) => e.textContent.trim()).join()`
const CHIPS = `[...document.querySelectorAll('.sitebar .filter-table-pill:not(.filter-table-pill-clear)')].map((e) => e.textContent.trim()).join()`
const MARKERS = `[...document.querySelectorAll('.map-marker.map-pin')].length`
const chip = (name: string, radius: string) =>
	messages.sites_near_chip.replace('{name}', name).replace('{radius}', radius)
/** The input of a field in the filter form. */
const field = (label: string) =>
	`document.getElementById([...document.querySelectorAll('.filter-table-label')].find((e) => e.textContent === '${label}').htmlFor)`
/** Sets the radius as typing and leaving the field would. */
const setRadius = (value: string) => `(() => {
	const input = ${field(messages.sites_near_radius)}
	input.value = '${value}'
	input.dispatchEvent(new InputEvent('input', { bubbles: true }))
	input.dispatchEvent(new Event('change', { bubbles: true }))
})()`
const ERRORS = `[...document.querySelectorAll('.filter-table-error')].map((e) => e.textContent).join('|')`
/** Picks a choice of a field in the filter form. */
async function choose(view: Bun.WebView, label: string, choice: string) {
	await view.evaluate(`${field(label)}.click()`)
	const option = `[...document.querySelectorAll('[role=option]')].find((e) => e.textContent.trim() === '${choice}')`
	await until(view, `!!${option}`)
	await view.evaluate(`${option}.click()`)
}

test('the radius keeps what is near a site or a pin, and says if that is gone', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url(`/sites?near=${MILL.id}&radius=5`))
	await until(view, `${NAMES} === 'Alte Mühle'`)
	expect(await view.evaluate(PILLS)).toBe(chip('Alte Mühle', '5'))

	await view.navigate(app.url(`/sites?near=${PIN.id}&radius=12&sort=distance`))
	await until(view, `${NAMES} === 'Oma,Alte Mühle'`)
	expect(
		await view.evaluate(`document.querySelector('.sites-table tbody').textContent`),
	).toContain('11 km')
	// Combined with the other filters.
	await view.navigate(app.url(`/sites?near=${PIN.id}&radius=12&cat=["mill"]`))
	await until(view, `${NAMES} === 'Alte Mühle'`)

	await view.navigate(app.url('/sites?near=gone&sort=distance'))
	await until(view, `${PILLS} === '${messages.sites_near_chip_missing}'`)
	expect(await view.evaluate(NAMES)).toBe('')
	await view.evaluate(`document.querySelector('.filter-table-pill').click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({})
}, 60_000)

test('the columns sort, by distance only with a reference', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	const sort = (label: string) =>
		`[...document.querySelectorAll('.data-table-sort')].find((e) => e.textContent.includes('${label}'))`
	await view.navigate(app.url('/sites'))
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	expect(await view.evaluate(`!!${sort(messages.mappage_distance)}`)).toBe(false)
	await view.evaluate(`${sort(messages.mappage_sort_name)}.click()`)
	await until(view, `${NAMES} === 'Oma,Burg Fels,Alte Mühle'`)
	expect(await view.evaluate(PARAMS)).toEqual({ dir: 'desc' })
	await view.evaluate(`${sort(messages.mappage_sort_name)}.click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)

	// The column comes with the reference, without loading the page again.
	await view.evaluate(
		`[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.startsWith('Filter')).click()`,
	)
	const apply = `[...document.querySelectorAll('.filter-table-form button')].find((b) => b.textContent.trim() === '${messages.filter_table_apply}').click()`
	await choose(view, messages.sites_near, 'Burg Fels')
	await view.evaluate(setRadius('22,5'))
	await view.evaluate(apply)
	await until(view, `new URLSearchParams(location.search).get('radius') === '22.5'`)
	await until(view, `!!${sort(messages.mappage_distance)}`)
	await view.evaluate(`${sort(messages.mappage_distance)}.click()`)
	await until(view, `${NAMES} === 'Burg Fels,Alte Mühle,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({
		near: CASTLE.id,
		radius: '22.5',
		sort: 'distance',
	})
	await view.evaluate(`${sort(messages.mappage_distance)}.click()`)
	await until(view, `${NAMES} === 'Oma,Alte Mühle,Burg Fels'`)
}, 60_000)

test('a column that is missing for now keeps its place', () => {
	expect(keepMissing(['c', 'a'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b'])
	expect(keepMissing(['b'], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
	expect(keepMissing([], ['a', 'b'])).toEqual(['a', 'b'])
})

test('columns sort with empty ones last, and their setup is remembered', async () => {
	await using app = serveApp(ADMIN, {
		...DATA,
		'sites.list': [
			{ ...MILL, condition: 'ruin', summary: 'Am Bach' },
			{ ...CASTLE, category: 'castle', condition: 'intact', summary: 'Über dem Tal' },
			site(3, 'Chausseehaus'),
		],
	})
	await using view = await openView({ width: 1280, height: 800 })
	// It takes all the room beside the sidebar.
	await view.cdp('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 800,
		deviceScaleFactor: 1,
		mobile: false,
	})
	await view.navigate(app.url('/sites'))
	await until(view, `document.querySelector('.data-table-scroll')?.clientWidth > 1600`)
	await view.cdp('Emulation.setDeviceMetricsOverride', {
		width: 1280,
		height: 800,
		deviceScaleFactor: 1,
		mobile: false,
	})
	const heads = `[...document.querySelectorAll('.sites-table th[data-column-key]')].map((e) => e.dataset.columnKey).join()`
	const sort = (key: string) => `document.querySelector('th[data-column-key=${key}] button')`
	await view.navigate(app.url('/sites'))
	await until(view, `${heads} === 'name,summary,category,condition,updated'`)
	expect(
		await view.evaluate(
			`[...document.querySelectorAll('td.sites-col-summary')].map((e) => e.textContent).join()`,
		),
	).toBe('Am Bach,Über dem Tal,–,–')
	// Those without a description stay last in both directions.
	await view.evaluate(`${sort('summary')}.click()`)
	await until(view, `new URLSearchParams(location.search).get('sort') === 'summary'`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Chausseehaus,Oma'`)
	await view.evaluate(`${sort('summary')}.click()`)
	await until(view, `${NAMES} === 'Burg Fels,Alte Mühle,Chausseehaus,Oma'`)
	await view.evaluate(`${sort('condition')}.click()`)
	await until(view, `new URLSearchParams(location.search).get('sort') === 'condition'`)
	await until(view, `${NAMES} === 'Burg Fels,Alte Mühle,Chausseehaus,Oma'`)
	await view.evaluate(`${sort('condition')}.click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Chausseehaus,Oma'`)

	// One shown, one moved and one widened.
	await view.evaluate(`document.querySelector('.data-table-customizer-button').click()`)
	const item = (label: string) =>
		`[...document.querySelectorAll('.data-table-customizer-item')].find((e) => e.textContent.trim() === '${label}')`
	await until(view, `!!${item(messages.site_access)}`)
	await view.evaluate(`${item(messages.site_access)}.querySelector('input').click()`)
	await until(view, `${heads} === 'name,summary,category,condition,access,updated'`)
	await view.evaluate(`(() => {
		const grip = ${item(messages.mappage_sort_updated)}.querySelector('.data-table-customizer-grip')
		grip.focus()
		grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }))
	})()`)
	await until(view, `${heads} === 'name,summary,category,condition,updated,access'`)
	const width = `Math.round(document.querySelector('th[data-column-key=category]').getBoundingClientRect().width)`
	const before = Number(await view.evaluate(width))
	await view.evaluate(
		`document.querySelector('th[data-column-key=category] .data-table-resize-handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))`,
	)
	await until(view, `${width} > ${before}`)
	const after = Number(await view.evaluate(width))

	// After loading again, and with the distance in its usual place.
	await view.navigate(app.url(`/sites?near=${PIN.id}&radius=100`))
	await until(view, `${heads} === 'name,summary,category,condition,updated,access,distance'`)
	expect(await view.evaluate(width)).toBe(after)
	// Narrow screens keep the setup, and the table scrolls sideways.
	const resize = (width: number) =>
		view.cdp('Emulation.setDeviceMetricsOverride', {
			width,
			height: 800,
			deviceScaleFactor: 1,
			mobile: false,
		})
	await resize(390)
	await until(
		view,
		`(() => { const e = document.querySelector('.data-table-scroll'); return e.clientWidth < 390 && e.scrollWidth > e.clientWidth })()`,
	)
	expect(
		await view.evaluate(`document.querySelector('.data-table-customizer').checkVisibility()`),
	).toBe(true)
	expect(await view.evaluate(heads)).toBe(
		'name,summary,category,condition,updated,access,distance',
	)
	expect(await view.evaluate(width)).toBe(after)
	await resize(1280)
	await view.evaluate(`document.querySelector('.data-table-customizer-button').click()`)
	await until(view, `!!${item(messages.site_access)}`)
	await view.evaluate(
		`[...document.querySelectorAll('.data-table-customizer-menu button')].find((e) => e.textContent.trim() === '${messages.table_columns_reset}').click()`,
	)
	await until(view, `${heads} === 'name,summary,category,condition,distance,updated'`)
	expect(await view.evaluate(`localStorage.getItem('hm.columns.sites')`)).toBeNull()
	expect(await view.evaluate(`localStorage.getItem('hm.columnWidths.sites')`)).toBeNull()
}, 60_000)

test("the map's filter dialog applies and saves filters, and keeps the sorting", async () => {
	const saved: SavedFilter[] = [
		{ name: 'Bei Oma', values: { near: PIN.id, radius: '12' } },
		{ name: 'Mühlen', values: { cat: ['mill'] } },
	]
	await using app = serveApp(ADMIN, {
		...DATA,
		'savedFilters.list': saved,
		'savedFilters.save': { ok: true },
	})
	await using view = await openView({ width: 390, height: 844, phone: true })
	const open = `document.querySelector('.sitebar button[aria-haspopup="dialog"]').click()`
	await view.navigate(app.url('/map?q=burg&sort=updated'))
	await until(view, `${MARKERS} === 1`)
	await view.evaluate(open)
	await choose(view, messages.filter_table_saved, 'Bei Oma')
	await until(view, `${CHIPS} === '${chip('Oma', '12')}'`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '12', sort: 'updated' })
	// The dialog stays, and its fields show what was applied.
	expect(await view.evaluate(`${field(messages.sites_near_radius)}.value`)).toBe('12')
	expect(await view.evaluate(`${field(messages.filter_table_saved)}.value`)).toBe('Bei Oma')
	// An icon beside the picker, disabled until the filter changed.
	const save = `document.querySelector('dialog:modal button[aria-label="${messages.filter_table_save_changes}: Bei Oma"]:not(:disabled)')`
	expect(await view.evaluate(`!!${save}`)).toBe(false)

	// Changed, it can be saved under the same name, which replaces it.
	await view.evaluate(setRadius('zwölf'))
	await until(view, `${ERRORS} === '${messages.sites_near_radius_invalid}'`)
	expect(await view.evaluate(PARAMS)).toMatchObject({ radius: '12' })
	await view.evaluate(setRadius('5'))
	await until(view, `${CHIPS} === '${chip('Oma', '5')}' && !!${save}`)
	await view.evaluate(`${save}.click()`)
	const sent = () => app.calls.filter((c) => c.name === 'savedFilters.save')
	for (let i = 0; !sent().length && i < 100; i++) await Bun.sleep(50)
	expect(sent().map((c) => c.input)).toEqual([
		{ table: 'sites', name: 'Bei Oma', values: { near: PIN.id, radius: '5' } },
	])

	// Without the reference its radius goes, too, and can't be set.
	await choose(view, messages.sites_near, messages.items_filter_any)
	await until(view, `${CHIPS} === '' && ${field(messages.sites_near_radius)}.disabled`)
	expect(await view.evaluate(PARAMS)).toEqual({ sort: 'updated' })
	// Without a reference there is no sorting by distance left.
	await view.navigate(app.url(`/map?near=${PIN.id}&sort=distance`))
	await until(view, `${CHIPS} === '${chip('Oma', '10')}'`)
	await view.evaluate(open)
	await choose(view, messages.filter_table_saved, 'Mühlen')
	await until(view, `${MARKERS} === 2`)
	expect(await view.evaluate(PARAMS)).toEqual({ cat: '["mill"]' })
}, 60_000)

test("the map's saved filters work in the table and are saved for both", async () => {
	await using app = serveApp(ADMIN, {
		...DATA,
		'savedFilters.list': [{ name: 'Bei Oma', values: { near: PIN.id, radius: '12' } }],
		'savedFilters.save': { ok: true },
	})
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url('/sites?sort=updated'))
	await until(view, `!!document.querySelector('.filter-table-saved input')`)
	await view.click('.filter-table-saved input')
	await view.press('ArrowDown')
	await view.press('Enter')
	await until(view, `${NAMES} === 'Alte Mühle,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '12', sort: 'updated' })
	// It counts as applied, not as changed.
	expect(
		await view.evaluate(
			`document.querySelector('.filter-table-saved input').getAttribute('aria-describedby')`,
		),
	).toBeNull()

	// Saved as the map stores it, with its reference and the radius as plain text.
	await view.evaluate(`(() => { window.sent = []; const send = window.fetch; window.fetch = async (...a) => {
		const request = new Request(...a)
		if (request.url.includes('savedFilters.save')) window.sent.push(await request.clone().text())
		return send(request) } })()`)
	await view.evaluate(
		`[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.startsWith('Filter')).click()`,
	)
	const button = (text: string) =>
		`[...document.querySelectorAll('.filter-table button')].find((b) => b.textContent.trim() === '${text}' && b.checkVisibility())`
	await until(view, `!!${button(messages.filter_table_save_new)}`)
	await view.evaluate(`${button(messages.filter_table_save_new)}.click()`)
	await view.click('.filter-table-save input')
	await view.type('Kopie')
	await view.press('Enter')
	await until(view, `window.sent.length === 1`)
	const sent = String(await view.evaluate('window.sent[0]'))
	expect(sent).toContain(`"near":"${PIN.id}"`)
	expect(sent).toContain('"radius":"12"')
}, 60_000)

test('the filter form says what is wrong with the radius and applies nothing until then', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/sites'))
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	const openForm = `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.startsWith('Filter')).click()`
	const apply = `[...document.querySelectorAll('.filter-table-form button')].find((b) => b.textContent.trim() === '${messages.filter_table_apply}').click()`
	const radius = field(messages.sites_near_radius)
	await view.evaluate(openForm)
	expect(await view.evaluate(`${radius}.inputMode`)).toBe('decimal')
	// Only with a reference.
	expect(await view.evaluate(`${radius}.disabled`)).toBe(true)
	await choose(view, messages.sites_near, 'Oma')
	await until(view, `!${radius}.disabled`)
	await view.evaluate(setRadius('zwölf'))
	await view.evaluate(apply)
	await until(view, `${ERRORS} === '${messages.sites_near_radius_invalid}'`)
	expect(await view.evaluate(PARAMS)).toEqual({})
	await view.evaluate(setRadius('12'))
	await until(view, `${ERRORS} === ''`)
	await view.evaluate(apply)
	await until(view, `${NAMES} === 'Alte Mühle,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '12' })

	// The reference takes its radius along.
	await view.evaluate(openForm)
	await choose(view, messages.sites_near, messages.items_filter_any)
	await view.evaluate(apply)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({})
}, 60_000)

test("a site's map button opens the map with it selected and the filters kept", async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/sites?q=burg'))
	await until(view, `${NAMES} === 'Burg Fels'`)
	const label = messages.sites_row_map.replace('{name}', 'Burg Fels')
	const link = `document.querySelector('.sites-table a[aria-label="${label}"]')`
	expect(await view.evaluate(`!!${link}.parentElement.closest('a')`)).toBe(false)
	const size = (await view.evaluate(`${link}.getBoundingClientRect().toJSON()`)) as DOMRect
	expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
	await view.evaluate(`${link}.click()`)
	await until(view, `document.querySelector('.mappage-sheet h2')?.textContent === 'Burg Fels'`)
	expect(await view.evaluate(PARAMS)).toEqual({ q: 'burg', site: CASTLE.id })
}, 60_000)

test('the map shows only the entries within the radius', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	const markers = `[...document.querySelectorAll('.map-marker.map-pin')].map((e) => e.getAttribute('aria-label')).sort().join()`
	await view.navigate(app.url(`/map?near=${PIN.id}&radius=12`))
	const center = messages.map_marker_center.replace('{label}', PIN.name)
	const mill = messages.map_marker_distance
		.replace('{label}', MILL.name)
		.replace('{distance}', '11 km')
	await until(view, `${markers} === '${mill},${center}'`)
	const distances = `[...document.querySelectorAll('.map-distance')].map((e) => e.textContent).filter(Boolean).join()`
	expect(await view.evaluate(distances)).toBe('11 km')
	expect(
		await view.evaluate(
			`document.querySelector('.map-marker.center.named .map-name').textContent`,
		),
	).toBe(PIN.name)
	const chip = messages.sites_near_chip.replace('{radius}', '12').replace('{name}', PIN.name)
	expect(await view.evaluate(CHIPS)).toBe(chip)
	await view.evaluate(`document.querySelector('.sitebar .filter-table-pill').click()`)
	await until(view, `${markers} === 'Alte Mühle,Burg Fels,Oma' && !location.search`)
	expect(await view.evaluate(distances)).toBe('')

	// The centre stays although the other filters leave it out.
	await view.navigate(app.url(`/map?near=${PIN.id}&radius=12&cat=["mill"]`))
	await until(view, `${markers} === '${mill},${center}'`)
	await view.evaluate(`document.querySelector('.map-marker.center').click()`)
	await until(view, `document.querySelector('.mappage-card h2')?.textContent === '${PIN.name}'`)
}, 60_000)

test("an entry's card starts the search around it", async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	const button = `document.querySelector(':is(.mappage-sheet, .mappage-card) button[aria-label="${messages.sites_near_search}"]')`
	const seen = `(() => {
		const map = document.querySelector('.site-map-canvas').getBoundingClientRect()
		return [...document.querySelectorAll('.map-marker.map-pin')].filter((e) => {
			const { x, y, right, bottom } = e.getBoundingClientRect()
			return x >= map.x && y >= map.y && right <= map.right && bottom <= map.bottom
		}).length
	})()`
	// The chosen radius stays, and the map moves out from the entry to all within it.
	await view.navigate(app.url(`/map?near=${PIN.id}&radius=12&site=${MILL.id}`))
	await until(view, `!!${button} && ${seen} === 1`)
	await view.evaluate(`${button}.click()`)
	await until(view, `${seen} === 3 && !document.querySelector('.mappage-sheet')`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: MILL.id, radius: '12' })

	// A pin's card has it, too, but not once it is the centre.
	await view.navigate(app.url(`/map?site=${PIN.id}`))
	await until(view, `!!${button}`)
	await view.evaluate(`${button}.click()`)
	await until(view, `!!document.querySelector('.map-marker.center')`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '10' })
	await view.evaluate(`document.querySelector('.map-marker.center').click()`)
	await until(view, `!!document.querySelector('.mappage-card h2')`)
	expect(await view.evaluate(`!!${button}`)).toBe(false)
}, 60_000)

test('on phones the filter button is only its icon and the count', async () => {
	await using app = serveApp(ADMIN, DATA)
	const label = messages.items_filter_button_count.replace('{count}', '1')
	const filter = `document.querySelector('.sitebar button[aria-label="${label}"]')`
	for (const [width, text] of [
		[390, '1'],
		[1280, `${messages.items_filter_button}1`],
	] as const) {
		await using view = await openView({ width, height: 844, phone: width < 640 })
		await view.navigate(app.url(`/map?near=${PIN.id}&radius=5`))
		await until(view, `!!${filter}`)
		expect(await view.evaluate(`${filter}.innerText.replace(/\\s/g, '')`)).toBe(text)
	}
}, 60_000)
