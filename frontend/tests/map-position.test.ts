// Searching for coordinates on the map page and in the command palette (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { searchedCoordinates } from '../src/components/sites/position-parse'
import { ADMIN, openView, serveApp, until } from './app'

const SITE = {
	id: '01900000-0000-7000-8000-000000000011',
	name: 'Alte Mühle',
	aliases: null,
	coverPhotoId: null,
	category: 'mill',
	lat: 48,
	lng: 11,
	summary: null,
	condition: null,
	access: null,
	usage: null,
	hazards: [],
	unconfirmed: false,
	updatedAt: new Date(0),
}
const DATA = {
	'sites.list': [SITE],
	'sites.search': [],
	'itemTypes.list': [],
	'tags.list': [],
}
const READER = { ...ADMIN, admin: false, rights: { ...ADMIN.rights, map: 'read' as const } }

const CARD = `document.querySelector('.mappage-card[role="status"]')`
const INPUT = `document.querySelector('.sitebar-search input')`
/** How far the pin's foot is from the middle of the map; large while there is none. */
const OFF_CENTER = `(() => {
	const pin = document.querySelector('.map-picker')?.getBoundingClientRect()
	const map = document.querySelector('.site-map-canvas')?.getBoundingClientRect()
	return pin && map ? Math.hypot(pin.x + pin.width / 2 - map.x - map.width / 2, pin.bottom - map.y - map.height / 2) : 9999
})()`
const shows = (position: string) =>
	`${CARD}?.textContent.includes('${position}') && ${OFF_CENTER} < 3`

async function palette(view: Bun.WebView, text: string) {
	await until(view, `!!document.querySelector('.palette-trigger')`)
	await view.press('k', { modifiers: ['Control'] })
	await until(view, `document.activeElement?.matches('.command-palette-input')`)
	await view.type(text)
	await until(
		view,
		`document.querySelector('.command-palette-option[aria-selected="true"]')?.textContent.includes('auf der Karte zeigen')`,
	)
	await view.press('Enter')
}

test('only clear coordinates count as such in a search', () => {
	expect(searchedCoordinates('48.1234, 10.5678')).toEqual({ lat: 48.1234, lng: 10.5678 })
	expect(searchedCoordinates('48,5 10,5')).toEqual({ lat: 48.5, lng: 10.5 })
	expect(searchedCoordinates('N 48 E 10')).toEqual({ lat: 48, lng: 10 })
	expect(searchedCoordinates(`48°30'0"N 10°30'0"E`)).toEqual({ lat: 48.5, lng: 10.5 })
	for (const text of ['12 10', '1/2', '48.1234, 10', '98.5, 10.5', 'Mühle 3', '3,5'])
		expect(searchedCoordinates(text)).toBeUndefined()
})

for (const size of [
	{ width: 1280, height: 800 },
	{ width: 390, height: 844, phone: true },
]) {
	test(`the map's search goes to coordinates (${size.width}px)`, async () => {
		await using app = serveApp(ADMIN, DATA)
		await using view = await openView(size)
		await view.navigate(app.url(`/map?q=x&site=${SITE.id}`))
		await until(view, `!!document.querySelector('.site-map-controls') && !!${INPUT}`)
		await view.evaluate(`(${INPUT}.focus(), ${INPUT}.select())`)
		await view.type('49.1234, 10.5678')
		await until(view, shows('49.123400, 10.567800'))
		expect(await view.evaluate(`${INPUT}.value`)).toBe('49.1234, 10.5678')
		await until(view, `location.search === ''`)
		if (!size.phone)
			expect(
				await view.evaluate(`${INPUT}.getBoundingClientRect().width`),
			).toBeLessThanOrEqual(384)

		// Cancelling removes the pin; Enter searches for the same again.
		await view.evaluate(`[...${CARD}.querySelectorAll('button')].at(-1).click()`)
		await until(view, `!${CARD} && !document.querySelector('.map-picker')`)
		await view.evaluate(`${INPUT}.focus()`)
		await view.press('Enter')
		await until(view, shows('49.123400, 10.567800'))

		// The new entry's form takes the position over.
		await view.evaluate(`${CARD}.querySelector('a[href^="/map/new"]').click()`)
		await until(
			view,
			`location.pathname === '/map/new' && document.querySelector('#site-position')?.value === '49.123400, 10.567800'`,
		)
	}, 60_000)
}

test('the palette opens coordinates on the map, from elsewhere and on the map itself', async () => {
	await using app = serveApp(READER, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url('/scan'))
	await palette(view, '49.1234, 10.5678')
	await until(view, `location.pathname === '/map' && ${shows('49.123400, 10.567800')}`)
	// Readers can't add anything there.
	expect(await view.evaluate(`${CARD}.querySelectorAll('a').length`)).toBe(0)
	expect(await view.evaluate(`${CARD}.querySelector('button').textContent`)).toBe(
		messages.common_close,
	)
	await palette(view, '50.5, 9.5')
	await until(view, shows('50.500000, 9.500000'))
	// The same again after the map was moved away.
	await view.evaluate(
		`document.querySelector('.maplibregl-canvas').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }))`,
	)
	await until(view, `${OFF_CENTER} > 90`)
	await palette(view, '50.5, 9.5')
	await until(view, shows('50.500000, 9.500000'))
}, 60_000)
