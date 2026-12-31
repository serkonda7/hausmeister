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

test('the filter dialog applies and saves filters, and keeps the sorting', async () => {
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
	const field = `document.querySelector('#sitefilter-saved')`
	const pick = async (name: string) => {
		await until(view, `!!${field}`)
		await view.click('#sitefilter-saved')
		const option = `[...document.querySelectorAll('[role="option"]')].find((e) => e.checkVisibility() && e.textContent.trim() === '${name}')`
		await until(view, `!!${option}`)
		await view.evaluate(`${option}.click()`)
	}
	await view.navigate(app.url('/sites?q=burg&sort=updated'))
	await until(view, `${NAMES} === 'Burg Fels'`)
	await view.evaluate(open)
	await pick('Bei Oma')
	await until(view, `${NAMES} === 'Alte Mühle,Oma'`)
	expect(await view.evaluate(PARAMS)).toEqual({ near: PIN.id, radius: '12', sort: 'updated' })
	// The dialog stays, and its fields show what was applied.
	expect(await view.evaluate(`document.querySelector('#sitefilter-radius').value`)).toBe('12')
	const save = `document.querySelector('dialog:modal button[type="submit"]')`
	const name = `document.querySelector('#sitefilter-save')`
	expect(await view.evaluate(`${name}.value`)).toBe('Bei Oma')
	expect(await view.evaluate(`${save}.disabled`)).toBe(true)

	// Changed, it can be saved under the same name, which replaces it.
	await view.evaluate(setRadius('5'))
	await until(view, `${NAMES} === 'Oma' && !${save}.disabled`)
	expect(await view.evaluate(`${name}.closest('form').textContent`)).toContain(
		messages.items_presets_replace_hint,
	)
	await view.evaluate(`(() => { window.sent = []; const send = window.fetch; window.fetch = (...a) => {
		window.sent.push(String(a[0]?.url ?? a[0])); return send(...a) } })()`)
	await view.evaluate(`${save}.click()`)
	await until(view, `window.sent.some((u) => u.includes('savedFilters.save'))`)

	// Without a reference there is no sorting by distance left.
	await view.navigate(app.url(`/sites?near=${PIN.id}&sort=distance`))
	await until(view, `${NAMES} === 'Oma,Alte Mühle' || ${NAMES} === 'Oma'`)
	await view.evaluate(open)
	await pick('Mühlen')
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
	expect(
		await view.evaluate(`document.querySelector('.sitebar .chip-item').textContent.trim()`),
	).toBe(chip)
	await view.evaluate(`document.querySelector('.sitebar .chip-item button').click()`)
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
	const button = `document.querySelector('.mappage-card button[aria-label="${messages.sites_near_search}"]')`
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
	await until(view, `${seen} === 3 && !document.querySelector('.mappage-card')`)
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
		[390, '(1)'],
		[1280, `${messages.items_filter_button}(1)`],
	] as const) {
		await using view = await openView({ width, height: 844, phone: width < 640 })
		await view.navigate(app.url(`/sites?near=${PIN.id}&radius=5`))
		await until(view, `!!${filter}`)
		expect(await view.evaluate(`${filter}.innerText.replace(/\\s/g, '')`)).toBe(text)
	}
}, 60_000)
