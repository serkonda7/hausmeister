// The search on lostplace.club in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { NearbyPlace, SiteDetail, SiteListRow } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const site = (n: number, name: string, lat: number): SiteListRow => ({
	id: `01900000-0000-7000-8000-00000000000${n}`,
	name,
	aliases: null,
	coverPhotoId: null,
	category: 'building',
	lat,
	lng: 12,
	summary: null,
	condition: null,
	access: null,
	usage: null,
	hazards: [],
	unconfirmed: false,
	updatedAt: new Date(0),
})
const START = site(1, 'Schloss', 49)
const TOWER = site(2, 'Wasserturm', 49.01)
const MILL = site(3, 'Mühle', 49.02)
const BRIDGE = site(4, 'Brücke', 49.015)
const FAR = site(5, 'Sägewerk', 50)
const DETAIL: SiteDetail = {
	...START,
	version: 1,
	level: 'manage',
	accessNote: null,
	heritage: null,
	hazardNote: null,
	security: [],
	checkedOn: null,
	built: null,
	usedUntil: null,
	facts: [],
	timeline: [],
	article: '',
	visibility: 'household',
	createdAt: new Date(0),
	photos: [],
	parts: [],
	sources: [],
	items: [],
}
const place = (id: number, name: string, lat: number, known?: SiteListRow): NearbyPlace => ({
	id,
	name,
	url: `https://lostplace.club/place.php?id=${id}`,
	lat,
	lng: 12,
	meters: Math.round((lat - 49) * 111_195),
	site: known ? { id: known.id, name: known.name } : null,
})

test.each([
	{ width: 360, height: 800, phone: true },
	{ width: 1280, height: 900 },
])(
	'compares, links and imports places around a site (%o)',
	async (size) => {
		await using app = serveApp(ADMIN, {
			'sites.list': [START, TOWER, MILL, BRIDGE, FAR],
			'sites.get': DETAIL,
			'sites.nearby': {
				places: [
					place(4, 'Burgschloss', 49.001),
					place(5, 'Pförtnerhaus', 49.003),
					place(1, 'Alte Ziegelei', 49.006),
					place(2, 'Wasserturm', 49.0102),
					place(3, 'Mühle am Bach', 49.02, MILL),
					place(6, 'Bergwerk', 49.08),
				],
				completeMeters: 7000,
			},
			'sites.import': { count: 2, updated: 1 },
			'sites.addSource': null,
		})
		await using view = await openView(size)
		const shot = async (name: string) => {
			if (!process.env.SHOTS) return
			await Bun.sleep(1500)
			await Bun.write(
				`${process.env.SHOTS}/${size.width}-${name}.png`,
				await view.screenshot(),
			)
		}
		const click = (selector: string, n = 0) =>
			view.evaluate(`document.querySelectorAll(${JSON.stringify(selector)})[${n}].click()`)
		const names = `[...document.querySelectorAll('.sitenearby-row .siteimport-name')].map((n) => n.textContent).join()`
		const compared = `document.querySelector('.sitenearby-pair > :last-child h3')?.textContent`
		const tick = (n: number) => click('.sitenearby-row input', n)

		// The map was left here, with a filter.
		const left = { lat: 49.3, lng: 12.1, zoom: 9 }
		const saved = `localStorage.getItem('hausmeister:map-view')`
		await view.navigate(app.url(`/sites/${START.id}/nearby`))
		await view.evaluate(
			`localStorage.setItem('hausmeister:map-view', ${JSON.stringify(JSON.stringify({ at: left, filters: '["x"]' }))})`,
		)
		await view.navigate('about:blank')
		await view.navigate(app.url(`/sites/${START.id}/nearby`))
		await until(view, `!!document.querySelector('form button[type="submit"]')`)
		await shot('0-start')
		await click('form button[type="submit"]')

		// What may be the site itself is compared first and not in the list yet.
		await until(view, `${compared} === 'Burgschloss'`)
		expect(await view.evaluate(names)).toBe('Alte Ziegelei,Wasserturm,Mühle am Bach')
		expect(
			await view.evaluate(
				`[...document.querySelectorAll('.sitenearby-row input')].map((i) => i.disabled).join()`,
			),
		).toBe('false,false,true')
		// The other sites here are only pins, grouped with close ones on a phone's small map.
		const pin = size.phone ? '.map-cluster' : '.map-marker[title="Brücke"]'
		await until(view, `!!document.querySelector('${pin}')`)
		expect(await view.evaluate(`!!document.querySelector('.sitelist-rows')`)).toBe(false)
		await shot('1-compare')

		// Turned down: an ordinary new place, although it is next to the site.
		await click('.sitenearby-compare .btn', 1)
		await until(view, `${compared} === 'Pförtnerhaus'`)
		expect(await view.evaluate(names)).toBe(
			'Burgschloss,Alte Ziegelei,Wasserturm,Mühle am Bach',
		)
		expect(
			await view.evaluate(
				`document.querySelector('.sitenearby-row').textContent.includes(${JSON.stringify(messages.sitenearby_updates)})`,
			),
		).toBe(false)
		await click('.sitenearby-compare .btn', 0)
		await until(view, `!document.querySelector('.sitenearby-pair')`)
		expect(app.calls.find((c) => c.name === 'sites.addSource')?.input).toMatchObject({
			siteId: START.id,
			entry: { url: 'https://lostplace.club/place.php?id=5' },
		})

		// Another radius needs no other search.
		const incomplete = `document.body.textContent.includes(${JSON.stringify(messages.sitenearby_incomplete)})`
		expect(await view.evaluate(incomplete)).toBe(false)
		await click('form input[type="radio"]', 2)
		await until(view, `${names}.endsWith('Bergwerk')`)
		expect(await view.evaluate(incomplete)).toBe(true)
		expect(app.calls.filter((c) => c.name === 'sites.nearby')).toHaveLength(1)

		await tick(1)
		await tick(2)
		await until(view, `!!document.querySelector('.map-marker.origin-update')`)
		// As a new site, and back.
		await click('.sitenearby-switch')
		await until(view, `!document.querySelector('.map-marker.origin-update')`)
		await click('.sitenearby-switch')
		await until(view, `!!document.querySelector('.map-marker.origin-update')`)
		// Ticked, but no longer within the radius.
		await tick(4)
		await click('form input[type="radio"]', 1)
		await until(view, `!${names}.includes('Bergwerk')`)
		expect(
			await view.evaluate(
				`document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
			),
		).toBe(true)
		await click('.sitenearby-row .siteimport-name', 2)
		await shot('2-ticked')
		await click('.save-bar [aria-expanded]')
		await view.evaluate(
			`document.querySelectorAll('.sitenearby-row')[2].scrollIntoView({ block: 'center' })`,
		)
		await shot('3-settings')

		await click('.save-bar .btn-lg')
		await until(view, `location.pathname === '/map'`)
		expect(app.calls.find((c) => c.name === 'sites.import')?.input).toEqual({
			sites: [expect.objectContaining({ name: 'Alte Ziegelei' })],
			updates: [
				{
					siteId: TOWER.id,
					source: {
						text: 'Wasserturm (lostplace.club)',
						url: 'https://lostplace.club/place.php?id=2',
					},
				},
			],
			visibility: 'household',
			unconfirmed: true,
		})

		// The map is where it was left instead of showing everything.
		await until(view, `!!document.querySelector('.mappage .maplibregl-canvas')`)
		await Bun.sleep(500)
		expect(JSON.parse(String(await view.evaluate(saved))).at).toEqual(left)
	},
	60_000,
)
