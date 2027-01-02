// The selected site on the map page: a side sheet, on phones one from below (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { SiteDetail, SiteListRow, SitePhotoRow } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const SITE: SiteListRow = {
	id: '01900000-0000-7000-8000-000000000011',
	name: 'Ziegelei Wiesental',
	aliases: 'Ziegelhütte Roth',
	coverPhotoId: 'p1',
	category: 'industry',
	lat: 48,
	lng: 11,
	summary: 'Ringofen mit Schornsteinstumpf am Waldrand.',
	condition: 'ruin',
	access: 'permission',
	usage: null,
	hazards: [],
	unconfirmed: false,
	updatedAt: new Date(0),
}
const OTHER: SiteListRow = {
	...SITE,
	id: '01900000-0000-7000-8000-000000000012',
	name: 'Burg Fels',
	category: 'castle',
	coverPhotoId: null,
	lat: 48.05,
	lng: 11.1,
}
const photo = (id: string): SitePhotoRow => ({
	id,
	caption: null,
	credit: null,
	dated: null,
	compare: null,
	group: null,
})
const DETAIL: SiteDetail = {
	...SITE,
	version: 1,
	level: 'manage',
	accessNote: 'Vorher beim Hof fragen.',
	heritage: 'building',
	hazardNote: null,
	security: [],
	checkedOn: null,
	built: '1897',
	usedUntil: '1968',
	facts: [{ label: 'Bauart', value: 'Ringofen mit 14 Kammern' }],
	timeline: [],
	article: '',
	visibility: 'household',
	createdAt: new Date(0),
	photos: [photo('p1'), photo('p2')],
	parts: [
		{
			id: 'a',
			name: 'Ringofen',
			note: 'Einstieg im Norden',
			lat: 48,
			lng: 11,
			shape: null,
			access: null,
			hazards: [],
		},
		{
			id: 'b',
			name: 'Lehmgrube',
			note: null,
			lat: 48,
			lng: 11,
			shape: null,
			access: null,
			hazards: [],
		},
	],
	sources: [],
	items: [],
}
const DATA = { 'sites.list': [SITE, OTHER], 'sites.search': [], 'sites.get': DETAIL }

const SHEET = `document.querySelector('.mappage-sheet')`
const LOADED = `${SHEET}?.textContent.includes('Lehmgrube')`
/** How far the foot of a pin is from the middle of the map. */
const offCenter = (name: string) => `(() => {
	const pin = document.querySelector('.map-pin[title="${name}"]').getBoundingClientRect()
	const map = document.querySelector('.site-map-canvas').getBoundingClientRect()
	return Math.hypot(pin.x + pin.width / 2 - map.x - map.width / 2, pin.bottom - map.bottom + map.height / 2)
})()`

test('the sheet beside the map shows the site and opens its photos', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url('/map'))
	await until(view, `document.querySelectorAll('.map-pin').length === 2`)
	// Off the middle before, in the middle of the narrower map after.
	expect(Number(await view.evaluate(offCenter(SITE.name)))).toBeGreaterThan(50)
	await view.evaluate(`document.querySelector('.map-pin[title="${SITE.name}"]').click()`)
	await until(view, `${LOADED} && ${offCenter(SITE.name)} < 3`)
	const text = String(await view.evaluate(`${SHEET}.textContent`))
	for (const part of [messages.site_heritage_building, DETAIL.accessNote!, '1897', 'Bauart'])
		expect(text).toContain(part)
	expect(
		await view.evaluate(
			`${SHEET}.getBoundingClientRect().left >= document.querySelector('.site-map').getBoundingClientRect().right`,
		),
	).toBe(true)

	await view.evaluate(`${SHEET}.querySelector('.mappage-sheet-hero').click()`)
	await until(view, `!!document.querySelector('dialog.photo-viewer:modal')`)
	// Only to look at, also for editors.
	expect(await view.evaluate(`!!document.querySelector('.photo-viewer form')`)).toBe(false)
}, 60_000)

test('the sheet warns of hazards and tells who watches; unknown shows nothing', async () => {
	const warned: SiteDetail = {
		...DETAIL,
		hazards: ['collapse', 'fall'],
		hazardNote: 'Dach im Westflügel eingestürzt.',
		security: ['cameras', 'guards'],
		checkedOn: '2026-03-01',
		parts: [{ ...DETAIL.parts[0]!, access: 'closed', hazards: ['pollutants'] }],
	}
	const warning = `${SHEET}?.querySelector('.site-hazards')`
	{
		await using app = serveApp(ADMIN, { ...DATA, 'sites.get': warned })
		await using view = await openView({ width: 1280, height: 800 })
		await view.navigate(app.url(`/map?site=${SITE.id}`))
		await until(view, `!!${warning}`)
		const shown = String(await view.evaluate(`${warning}.textContent`))
		for (const text of [
			messages.site_hazards,
			messages.site_hazard_collapse,
			messages.site_hazard_fall,
			warned.hazardNote!,
		])
			expect(shown).toContain(text)
		expect(await view.evaluate(`!!${warning}.querySelector('svg')`)).toBe(true)
		const text = String(await view.evaluate(`${SHEET}.textContent`))
		for (const part of [
			`${messages.site_security}: ${messages.site_security_cameras}, ${messages.site_security_guards}`,
			messages.site_checked_on.replace('{date}', '01.03.2026'),
			messages.site_access_closed,
			messages.site_hazard_pollutants,
		])
			expect(text).toContain(part)
	}
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url(`/map?site=${SITE.id}`))
	await until(view, LOADED)
	expect(await view.evaluate(`!!${warning}`)).toBe(false)
	const text = String(await view.evaluate(`${SHEET}.textContent`))
	for (const part of [messages.site_hazards, messages.site_security])
		expect(text).not.toContain(part)
}, 60_000)

test('a site that fails to load still shows what the list knows', async () => {
	await using app = serveApp(ADMIN, { 'sites.list': [SITE], 'sites.search': [] })
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url(`/map?site=${SITE.id}`))
	await until(view, `!!${SHEET}?.querySelector('[role="alert"]')`)
	expect(await view.evaluate(`${SHEET}.textContent`)).toContain(SITE.summary)
	expect(await view.evaluate(`!!${SHEET}.querySelector('a[href="/sites/${SITE.id}"]')`)).toBe(
		true,
	)
}, 60_000)

test('on phones the sheet opens over the map by tap, key and swipe', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	const handle = `document.querySelector('.mappage-sheet-handle')`
	const expanded = (is: boolean) => `${handle}.ariaExpanded === '${is}'`
	const mapHeight = `document.querySelector('.site-map').clientHeight`
	const top = `Math.round(${SHEET}.firstElementChild.getBoundingClientRect().top)`
	await view.navigate(app.url(`/map?site=${SITE.id}`))
	await until(view, LOADED)
	const [height, low] = [await view.evaluate(mapHeight), Number(await view.evaluate(top))]

	await view.click('.mappage-sheet-handle')
	await until(view, `${expanded(true)} && ${top} < ${low - 200}`)
	expect(await view.evaluate(mapHeight)).toBe(height)
	// Search and filters stay in reach.
	await Bun.sleep(300)
	expect(
		await view.evaluate(
			`${top} > document.querySelector('.mappage-head').getBoundingClientRect().bottom`,
		),
	).toBe(true)

	const swipe = async (by: number) => {
		await Bun.sleep(300)
		const y = Number(await view.evaluate(`${handle}.getBoundingClientRect().y`)) + 10
		const touch = (type: string, at?: number) =>
			view.cdp('Input.dispatchTouchEvent', {
				type,
				touchPoints: at === undefined ? [] : [{ x: 195, y: at }],
			})
		await touch('touchStart', y)
		await touch('touchMove', y + by / 2)
		await touch('touchMove', y + by)
		await touch('touchEnd')
	}
	await swipe(150)
	await until(view, `${expanded(false)} && ${top} === ${low}`)
	await swipe(-150)
	await until(view, expanded(true))
	await view.evaluate(`${handle}.focus()`)
	await view.press('Enter')
	await until(view, expanded(false))

	// Another site starts low again.
	await view.press('Enter')
	await until(view, expanded(true))
	await view.evaluate(`document.querySelector('.map-pin[title="${OTHER.name}"]').click()`)
	await until(view, `${SHEET}.ariaLabel === '${OTHER.name}' && ${expanded(false)}`)
}, 60_000)
