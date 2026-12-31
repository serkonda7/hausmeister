// The radius around an entry, the saved filters and the rows' map links of the list of
// entries: the URL rules (src/lib/sites) and the page in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { MapPinRow } from 'shared/src/map-pins/types'
import type { SavedFilter } from 'shared/src/saved-filters'
import type { SiteListRow } from 'shared/src/sites/types'
import { fromSiteValues, toSiteValues } from '../src/lib/sites/filter-presets'
import { parseMapSearch, patchSiteSearch } from '../src/lib/sites/list-search'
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

const NAMES = `[...document.querySelectorAll('.sitelist-name > .medium')].map((e) => e.textContent).join()`
const PARAMS = `Object.fromEntries(new URLSearchParams(location.search))`
const CHIPS = `[...document.querySelectorAll('.sitebar .chip-item')].map((e) => e.textContent.trim()).join()`
const button = (text: string) =>
	`[...document.querySelectorAll('button')].find((b) => b.checkVisibility() && b.textContent.trim() === '${text}')`
const chip = (name: string, radius: string) =>
	messages.sites_near_chip.replace('{name}', name).replace('{radius}', radius)
/** Sets the radius as typing and leaving the field would. */
const setRadius = (value: string) => `(() => {
	const input = document.querySelector('#sitefilter-radius')
	input.value = '${value}'
	input.dispatchEvent(new InputEvent('input', { bubbles: true }))
	input.dispatchEvent(new Event('change', { bubbles: true }))
})()`

test('the radius keeps what is near a site or a pin, and says if that is gone', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url(`/sites?near=${MILL.id}&radius=5`))
	await until(view, `${NAMES} === 'Alte Mühle'`)
	expect(await view.evaluate(CHIPS)).toContain(chip('Alte Mühle', '5'))

	await view.navigate(app.url(`/sites?near=${PIN.id}&radius=12&sort=distance`))
	await until(view, `${NAMES} === 'Oma,Alte Mühle'`)
	expect(await view.evaluate(`document.querySelector('.sitelist-rows').textContent`)).toContain(
		'11 km',
	)
	// Combined with the other filters.
	await view.navigate(app.url(`/sites?near=${PIN.id}&radius=12&cat=["mill"]`))
	await until(view, `${NAMES} === 'Alte Mühle'`)

	await view.navigate(app.url('/sites?near=gone&sort=distance'))
	await until(view, `${CHIPS}.includes('${messages.sites_near_chip_missing}')`)
	expect(await view.evaluate(NAMES)).toBe('')
	await view.evaluate(`document.querySelector('.sitebar .chip-item button').click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({})
}, 60_000)

test('"Nähe" asks for a reference and then sorts by it', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url('/sites'))
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	expect(await view.evaluate(`document.querySelector('.sitelist-rows').textContent`)).not.toMatch(
		/\d km/,
	)
	await view.evaluate(
		`[...document.querySelectorAll('.segmented-control-segment')].find((e) => e.textContent.trim() === '${messages.mappage_sort_distance}').click()`,
	)
	await until(view, `document.activeElement?.id === 'sitefilter-near'`)
	expect(await view.evaluate(`document.querySelector('#sitefilter-radius').disabled`)).toBe(true)
	await view.click('#sitefilter-near')
	await view.type('Burg')
	await view.press('Enter')
	await until(view, `new URLSearchParams(location.search).get('sort') === 'distance'`)
	expect(await view.evaluate(PARAMS)).toEqual({
		near: CASTLE.id,
		radius: '10',
		sort: 'distance',
	})

	await view.evaluate(setRadius('zwölf'))
	await until(view, `!!document.querySelector('#sitefilter-radius-error')`)
	expect(await view.evaluate(PARAMS)).toMatchObject({ radius: '10' })
	await view.evaluate(setRadius('22,5'))
	await until(view, `new URLSearchParams(location.search).get('radius') === '22.5'`)
	await until(view, `${NAMES} === 'Burg Fels,Alte Mühle,Oma'`)
	expect(await view.evaluate(CHIPS)).toContain(chip('Burg Fels', '22,5'))
}, 60_000)

test('a saved filter replaces all filters and keeps the sorting', async () => {
	const saved: SavedFilter[] = [
		{ name: 'Bei Oma', values: { near: PIN.id, radius: '12' } },
		{ name: 'Mühlen', values: { cat: ['mill'] } },
	]
	await using app = serveApp(ADMIN, { ...DATA, 'savedFilters.list': saved })
	await using view = await openView({ width: 390, height: 844, phone: true })
	const open = `document.querySelector('.sitebar button[aria-label="${messages.filter_table_saved}"]').click()`
	await view.navigate(app.url('/sites?q=burg&sort=updated'))
	await until(view, `${NAMES} === 'Burg Fels'`)
	await view.evaluate(open)
	await until(view, `!!${button('Bei Oma')}`)
	await view.evaluate(`${button('Bei Oma')}.click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '12', sort: 'updated' })

	// Without a reference there is no sorting by distance left.
	await view.navigate(app.url(`/sites?near=${PIN.id}&sort=distance`))
	await until(view, `${NAMES} === 'Oma'`)
	await view.evaluate(open)
	await until(view, `!!${button('Mühlen')}`)
	await view.evaluate(`${button('Mühlen')}.click()`)
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels'`)
	expect(await view.evaluate(PARAMS)).toEqual({ cat: '["mill"]' })
}, 60_000)

test("a site's map button opens the map with it selected and the filters kept", async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/sites?q=burg'))
	await until(view, `${NAMES} === 'Burg Fels'`)
	const label = messages.sites_row_map.replace('{name}', 'Burg Fels')
	const link = `document.querySelector('.sitelist-rows a[aria-label="${label}"]')`
	expect(await view.evaluate(`!!${link}.parentElement.closest('a')`)).toBe(false)
	const size = (await view.evaluate(`${link}.getBoundingClientRect().toJSON()`)) as DOMRect
	expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
	await view.evaluate(`${link}.click()`)
	await until(view, `document.querySelector('.mappage-card h2')?.textContent === 'Burg Fels'`)
	expect(await view.evaluate(PARAMS)).toEqual({ q: 'burg', site: CASTLE.id })
}, 60_000)

test('the map shows only the entries within the radius', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	const markers = `[...document.querySelectorAll('.map-marker.map-pin')].map((e) => e.getAttribute('aria-label')).sort().join()`
	await view.navigate(app.url(`/map?near=${PIN.id}&radius=12`))
	await until(view, `${markers} === 'Alte Mühle,Oma'`)
	const chip = messages.sites_near_chip.replace('{radius}', '12').replace('{name}', PIN.name)
	expect(
		await view.evaluate(`document.querySelector('.sitebar .chip-item').textContent.trim()`),
	).toBe(chip)
	await view.evaluate(`document.querySelector('.sitebar .chip-item button').click()`)
	await until(view, `${markers} === 'Alte Mühle,Burg Fels,Oma' && !location.search`)
}, 60_000)

test('on phones the filter button is only its icon and the count', async () => {
	await using app = serveApp(ADMIN, DATA)
	const label = messages.items_filter_button_count.replace('{count}', '1')
	const filter = `document.querySelector('.sitebar button[aria-label="${label}"]')`
	for (const [width, text] of [
		[390, '(1)'],
		[1280, `${messages.items_filter_button}(1)`],
	] as const) {
		await using view = await openView({ width, height: 844, phone: width < 640 })
		await view.navigate(app.url(`/sites?near=${PIN.id}&radius=5`))
		await until(view, `!!${filter}`)
		expect(await view.evaluate(`${filter}.innerText.replace(/\\s/g, '')`)).toBe(text)
	}
}, 60_000)
