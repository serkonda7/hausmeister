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
	'tells new places, sites here and sites to update apart (%o)',
	async (size) => {
		await using app = serveApp(ADMIN, {
			'sites.list': [START, TOWER, MILL, BRIDGE, FAR],
			'sites.get': DETAIL,
			'sites.nearby': {
				places: [
					place(1, 'Alte Ziegelei', 49.006),
					place(2, 'Wasserturm', 49.0102),
					place(3, 'Mühle am Bach', 49.02, MILL),
				],
				complete: true,
			},
			'sites.import': { count: 1, updated: 1 },
		})
		await using view = await openView(size)
		await view.navigate(app.url(`/sites/${START.id}/nearby`))
		await until(view, `!!document.querySelector('form button[type="submit"]')`)
		await view.evaluate(`document.querySelector('form button[type="submit"]').click()`)
		await until(view, `document.querySelectorAll('.siteimport-row').length === 3`)

		const pills = `[...document.querySelectorAll('.siteimport-row .pill')].map((p) => p.textContent).join()`
		const {
			siteimport_new: isNew,
			siteimport_existing: here,
			siteimport_updated: update,
		} = messages
		expect(await view.evaluate(pills)).toBe([isNew, here, here].join())
		expect(
			await view.evaluate(
				`[...document.querySelectorAll('.siteimport-row input')].map((i) => i.disabled).join()`,
			),
		).toBe('false,false,true')
		expect(
			await view.evaluate(
				`[...document.querySelectorAll('.sitelist-name .medium')].map((n) => n.textContent).join()`,
			),
		).toBe('Brücke')

		const tick = (n: number) =>
			view.evaluate(
				`document.querySelectorAll('.siteimport-row')[${n}].querySelector('input').click()`,
			)
		await tick(1)
		await until(view, `${pills} === ${JSON.stringify([isNew, update, here].join())}`)
		await until(view, `!!document.querySelector('.map-marker.origin-update')`)
		await tick(0)
		expect(
			await view.evaluate(
				`document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
			),
		).toBe(true)
		if (process.env.SHOTS) {
			await Bun.sleep(1500)
			for (const [i, sel] of ['.siteimport-legend', '.siteimport-list'].entries()) {
				await view.evaluate(`document.querySelector('${sel}').scrollIntoView()`)
				await Bun.sleep(500)
				await Bun.write(
					`${process.env.SHOTS}/${size.width}-${i}.png`,
					await view.screenshot(),
				)
			}
		}

		await view.evaluate(`document.querySelector('.save-bar button').click()`)
		await until(view, `location.pathname === '/map'`)
		expect(app.calls.find((c) => c.name === 'sites.import')?.input).toMatchObject({
			sites: [{ name: 'Alte Ziegelei' }],
			updates: [
				{ siteId: TOWER.id, source: { url: 'https://lostplace.club/place.php?id=2' } },
			],
		})
	},
	60_000,
)
