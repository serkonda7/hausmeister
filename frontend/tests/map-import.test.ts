// The import in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { SiteListRow } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const placemark = (name: string, at: string) =>
	`<Placemark><name>${name}</name><Point><coordinates>${at}</coordinates></Point></Placemark>`
const KML = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Alte Bergwerke</name>${placemark(
	'Grube Anna',
	'11,48',
)}${placemark('Wasserturm', '12,49')}</Document></kml>`
const KNOWN: SiteListRow = {
	id: '01900000-0000-7000-8000-000000000002',
	name: 'Wasserturm',
	aliases: null,
	coverPhotoId: null,
	category: 'building',
	lat: 49,
	lng: 12,
	summary: null,
	condition: null,
	access: null,
	usage: null,
	hazards: [],
	unconfirmed: false,
	updatedAt: new Date(0),
}

test('an import starts at the source and leaves likely duplicates unticked', async () => {
	await using app = serveApp(ADMIN, { 'sites.list': [KNOWN], 'sites.mapLink': { kml: KML } })
	await using view = await openView({ width: 360, height: 800, phone: true })
	await view.navigate(app.url('/map/import'))
	await until(view, `!!document.querySelector('#siteimport-link')`)

	const next = `document.querySelector('.save-bar button[type="submit"]').click()`
	await view.evaluate(next)
	await until(view, `!!document.querySelector('#siteimport-link-error')`)
	expect(await view.evaluate(`document.activeElement.id`)).toBe('siteimport-link')

	await view.type('https://maps.app.goo.gl/x')
	await view.evaluate(next)
	await until(view, `!!document.querySelector('#siteimport-result')`)
	expect(await view.evaluate(`document.querySelector('#siteimport-result').textContent`)).toBe(
		'Alte Bergwerke',
	)
	expect(
		await view.evaluate(
			`[...document.querySelectorAll('.siteimport-row input')].map((i) => i.checked).join()`,
		),
	).toBe('true,false')
	expect(await view.evaluate(`document.querySelector('.save-bar button').textContent`)).toBe(
		messages.siteimport_submit_one,
	)

	// Back to the source, with the link still there.
	await view.evaluate(`document.querySelector('.siteimport-source button').click()`)
	await until(view, `document.activeElement?.id === 'siteimport-link'`)
	expect(await view.evaluate(`document.activeElement.value`)).toBe('https://maps.app.goo.gl/x')
}, 60_000)
