// Moving between the map, the list of entries and the forms, in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { MapPinRow } from 'shared/src/map-pins/types'
import type { SiteListRow } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const site = (n: number, name: string, category: SiteListRow['category']): SiteListRow => ({
	id: `01900000-0000-7000-8000-00000000001${n}`,
	name,
	aliases: null,
	coverPhotoId: null,
	category,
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
const DATA = {
	'sites.list': [site(1, 'Alte Mühle', 'mill'), site(2, 'Burg Fels', 'castle')],
	'mapPins.list': [PIN],
	'sites.search': [],
}
const NAMES = `[...document.querySelectorAll('.sitelist-name > .medium')].map((e) => e.textContent).join()`
const clickText = (selector: string, text: string) =>
	`[...document.querySelectorAll('${selector}')].find((e) => e.textContent.trim() === '${text}').click()`
const HREF = `location.pathname + decodeURIComponent(location.search)`

test('the list has the pins, and the map takes its filters over', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/sites'))
	await until(view, `${NAMES} === 'Alte Mühle,Burg Fels,Oma'`)
	await view.navigate(app.url('/sites?cat=["pin","mill"]&sort=updated'))
	await until(view, `${NAMES} === 'Alte Mühle,Oma'`)

	const filters = `?cat=["pin","mill"]&sort=updated`
	await view.evaluate(clickText('.tabbar-cell', messages.nav_map))
	await until(view, `${HREF} === '/map${filters}' && !!document.querySelector('.mappage')`)
	expect(
		await view.evaluate(
			`document.querySelectorAll('.sitebar .filter-table-pill:not(.filter-table-pill-clear)').length`,
		),
	).toBe(2)

	await view.evaluate(clickText('.tabbar-cell', messages.nav_sites))
	await until(view, `${HREF} === '/sites${filters}' && ${NAMES} === 'Alte Mühle,Oma'`)
	await view.evaluate(`document.querySelectorAll('.sitelist-row')[1].click()`)
	await until(view, `document.querySelector('.mappage-card h2')?.textContent === 'Oma'`)
}, 60_000)

test('cancelling a new entry leads back to the page before, whatever tab is open', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 390, height: 844, phone: true })
	const cancel = clickText('.save-bar button', messages.common_cancel)
	await view.navigate(app.url('/sites?q=burg'))
	await until(view, `${NAMES} === 'Burg Fels'`)
	await view.evaluate(`document.querySelector('.page-header a[href="/map/new"]').click()`)
	await until(view, `!!document.querySelector('#site-position')`)
	await view.evaluate(clickText('.page-tabs a', messages.mapadd_pin))
	await until(view, `!!document.querySelector('#pin-name')`)

	// Something entered: it asks first, and staying keeps the page.
	await view.click('#pin-name')
	await view.type('Opa')
	const answer = (text: string) => clickText('dialog:modal button', text)
	const asked = `!!document.querySelector('dialog:modal')`
	await view.evaluate(cancel)
	await until(view, asked)
	await view.evaluate(answer(messages.common_cancel))
	await until(view, `!(${asked}) && location.pathname === '/map/pin'`)
	expect(await view.evaluate(`document.querySelector('#pin-name').value`)).toBe('Opa')
	await view.evaluate(cancel)
	await until(view, asked)
	await view.evaluate(answer(messages.common_discard_changes))
	await until(view, `${HREF} === '/sites?q=burg'`)
	await until(view, `${NAMES} === 'Burg Fels'`)

	// Opened directly there is no page before.
	await view.navigate(app.url('/map/import'))
	await until(view, `!!document.querySelector('.save-bar')`)
	await view.evaluate(cancel)
	await until(view, `${HREF} === '/map'`)
}, 60_000)

test('a narrow list keeps its columns and scrolls sideways', async () => {
	await using app = serveApp(ADMIN, {
		...DATA,
		'sites.list': [
			{ ...site(1, 'Alte Mühle', 'mill'), summary: 'Wassermühle am Bach. '.repeat(8) },
		],
	})
	for (const width of [390, 1000]) {
		await using view = await openView({ width, height: 844, phone: width < 640 })
		await view.navigate(app.url('/sites'))
		await until(view, `${NAMES} === 'Alte Mühle,Oma'`)
		const shown = (selector: string) =>
			view.evaluate(
				`[...document.querySelectorAll('.sites-table ${selector}')].every((e) => e.checkVisibility()) && !!document.querySelector('.sites-table ${selector}')`,
			)
		expect(await shown('.data-table-customizer-button')).toBe(true)
		expect(await shown('td.sites-col-summary')).toBe(true)
		expect(await shown('td.sites-col-detail')).toBe(true)
		// Long descriptions are cut after two lines.
		expect(
			await view.evaluate(
				`(() => { const e = document.querySelector('.sites-table .sitelist-summary'); return e.scrollHeight > e.clientHeight })()`,
			),
		).toBe(true)
		// The table scrolls, the page does not.
		expect(
			await view.evaluate(
				`document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
			),
		).toBe(true)
		// The map button stays in view.
		expect(
			await view.evaluate(
				`(() => { const box = document.querySelector('.sites-table .data-table-scroll').getBoundingClientRect(); const map = document.querySelector('.sites-table .sitelist-map').getBoundingClientRect(); return map.left >= box.left && map.right <= box.right })()`,
			),
		).toBe(true)
		if (width < 640)
			expect(
				await view.evaluate(
					`(() => { const e = document.querySelector('.sites-table .data-table-scroll'); return e.scrollWidth > e.clientWidth })()`,
				),
			).toBe(true)
	}
}, 60_000)
