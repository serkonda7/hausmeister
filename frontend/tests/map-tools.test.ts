// The tools on the map page: editing the chosen site and measuring distances (tests/app.ts).
// The map needs WebGL2, which tests/app.ts turns on in software.
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import type { SiteListRow } from 'shared/src/sites/types'
import { ADMIN, openView, serveApp, until } from './app'

const SITE: SiteListRow = {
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
const DATA = { 'sites.list': [SITE], 'sites.search': [] }
const READER = {
	...ADMIN,
	admin: false,
	rights: { ...ADMIN.rights, map: 'read' as const },
}
const CARD = `document.querySelector('.mappage-sheet[aria-label="Alte Mühle"]')`
const EDIT = `${CARD}?.querySelector('a[href="/sites/${SITE.id}/edit"]')`
const CONTROLS = `[...document.querySelectorAll('.site-map-controls button')].map((b) => b.getAttribute('aria-label')).join()`
const PANEL = `document.querySelector('.mappage-card[aria-label="${messages.map_measure}"]')`
const LENGTH = `${PANEL}?.querySelector('[role="status"] p').textContent`
const TOGGLE = `.site-map-controls button[aria-label="${messages.map_measure}"]`

test('the sheet of a site links to its form for those who may edit it', async () => {
	for (const [user, editable] of [
		[ADMIN, true],
		[READER, false],
	] as const) {
		await using app = serveApp(user, DATA)
		await using view = await openView({ width: 390, height: 844, phone: true })
		await view.navigate(app.url(`/map?site=${SITE.id}`))
		await until(view, `!!${CARD}`)
		expect(await view.evaluate(`!!${EDIT}`)).toBe(editable)
	}
}, 60_000)

test('measuring takes points from the map and from pins, without zoom buttons', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url(`/map?site=${SITE.id}`))
	await until(view, `!!document.querySelector('.site-map-controls')`)
	expect(await view.evaluate(CONTROLS)).toBe(`${messages.map_measure},${messages.map_locate}`)
	await until(view, `!!document.querySelector('.maplibregl-ctrl-scale')`)

	// It takes the place of the selected site's sheet.
	await view.click(TOGGLE)
	await until(view, `!!${PANEL} && !${CARD}`)
	expect(await view.evaluate(LENGTH)).toBe('0 m')
	expect(await view.evaluate(`document.querySelector('${TOGGLE}').ariaPressed`)).toBe('true')

	const box = (await view.evaluate(
		`document.querySelector('.site-map-canvas').getBoundingClientRect().toJSON()`,
	)) as DOMRect
	const corners = `document.querySelectorAll('.map-corner').length`
	await view.click(box.x + box.width * 0.25, box.y + box.height * 0.3)
	await until(view, `${corners} === 1`)
	await view.click(box.x + box.width * 0.75, box.y + box.height * 0.3)
	await until(view, `${corners} === 2 && ${LENGTH} !== '0 m'`)
	expect(await view.evaluate(LENGTH)).toMatch(/^(\d+ m|[\d.]+,\d\d km)$/)

	// The part's length stands along it, and both follow a drag before it ends.
	const labels = `[...document.querySelectorAll('.map-length')].map((e) => e.textContent).join('|')`
	const before = String(await view.evaluate(LENGTH))
	expect(await view.evaluate(labels)).toBe(before)
	const mouse = (type: string, x: number, y: number) =>
		view.cdp('Input.dispatchMouseEvent', {
			type,
			x,
			y,
			button: 'left',
			buttons: 1,
			clickCount: 1,
		})
	const [x, y] = [box.x + box.width * 0.75, box.y + box.height * 0.3]
	await mouse('mousePressed', x, y)
	await mouse('mouseMoved', x - 50, y + 50)
	await mouse('mouseMoved', x - 200, y + 150)
	await until(view, `${LENGTH} !== '${before}' && ${labels} === ${LENGTH}`)
	const during = await view.evaluate(LENGTH)
	await mouse('mouseReleased', x - 200, y + 150)
	await Bun.sleep(100)
	expect(await view.evaluate(LENGTH)).toBe(during)
	expect(await view.evaluate(corners)).toBe(2)

	// A pin is the next point and doesn't get selected.
	await view.evaluate(`document.querySelector('.map-marker.map-pin').click()`)
	await until(view, `${corners} === 3`)
	expect(await view.evaluate(`location.search`)).not.toContain('site=')

	await view.evaluate(
		`[...${PANEL}.querySelectorAll('button')].find((b) => b.textContent.trim() === '${messages.map_measure_done}').click()`,
	)
	await until(view, `!${PANEL} && ${corners} === 0`)
}, 60_000)

test('a button shows all entries again', async () => {
	const other = { ...SITE, id: '01900000-0000-7000-8000-000000000012', lat: 49, lng: 12 }
	await using app = serveApp(ADMIN, { ...DATA, 'sites.list': [SITE, other] })
	await using view = await openView({ width: 390, height: 844, phone: true })
	// Close to one of them, the other is out of view.
	await view.navigate(app.url(`/map?site=${SITE.id}`))
	await until(view, `!!document.querySelector('.site-map-controls')`)
	expect(await view.evaluate(CONTROLS)).toBe(
		`${messages.map_measure},${messages.map_fit},${messages.map_locate}`,
	)
	const visible = `(() => { const box = document.querySelector('.site-map-canvas').getBoundingClientRect(); return [...document.querySelectorAll('.map-marker.map-pin')].filter((e) => { const r = e.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom }).length })()`
	await until(view, `${visible} === 1`)
	await view.click(`.site-map-controls button[aria-label="${messages.map_fit}"]`)
	await until(view, `${visible} === 2`)
}, 60_000)

test('a right click offers a new entry, but not while measuring', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	await view.navigate(app.url('/map'))
	await until(view, `!!document.querySelector('.site-map-controls')`)
	const box = (await view.evaluate(
		`document.querySelector('.site-map-canvas').getBoundingClientRect().toJSON()`,
	)) as DOMRect
	const rightClick = async () => {
		const at = { x: box.x + 200, y: box.y + 200, button: 'right', clickCount: 1 }
		await view.cdp('Input.dispatchMouseEvent', { ...at, type: 'mousePressed', buttons: 2 })
		await view.cdp('Input.dispatchMouseEvent', { ...at, type: 'mouseReleased', buttons: 0 })
	}
	const picker = `!!document.querySelector('.map-picker')`
	await rightClick()
	await until(view, picker)

	// Measuring drops the spot and keeps new ones away.
	await view.click(TOGGLE)
	await until(view, `!!${PANEL} && !${picker}`)
	await rightClick()
	await Bun.sleep(300)
	expect(await view.evaluate(`!!${PANEL} && !${picker}`)).toBe(true)
}, 60_000)

test('the map opens where it was left, also after a reload', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	const saved = `localStorage.getItem('hausmeister:map-view')`
	const pinX = `Math.round(document.querySelector('.map-pin')?.getBoundingClientRect().x)`
	await view.navigate(app.url('/map'))
	await until(view, `!!document.querySelector('.map-pin')`)
	const fitted = Number(await view.evaluate(pinX))

	// The arrow key moves the map by 100px; it is saved once it rests.
	const before = JSON.stringify(await view.evaluate(saved))
	await view.evaluate(
		`document.querySelector('.maplibregl-canvas').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }))`,
	)
	await until(view, `${saved} && ${saved} !== ${before} && ${pinX} < ${fitted - 90}`)
	// D moves it the same way, A back.
	const press = (code: string) =>
		view.evaluate(
			`(() => { const c = document.querySelector('.maplibregl-canvas'); c.focus({ focusVisible: true }); for (const type of ['keydown', 'keyup']) c.dispatchEvent(new KeyboardEvent(type, { code: '${code}', bubbles: true })) })()`,
		)
	await Bun.sleep(400)
	await press('KeyD')
	await until(view, `${pinX} < ${fitted - 190}`)
	expect(
		await view.evaluate(
			`getComputedStyle(document.querySelector('.maplibregl-canvas')).outlineStyle`,
		),
	).toBe('none')
	await Bun.sleep(400)
	await press('KeyA')
	await until(view, `${pinX} > ${fitted - 110}`)
	// At rest, and then stored.
	await Bun.sleep(1000)
	const left = Number(await view.evaluate(pinX))

	await view.navigate('about:blank')
	await view.navigate(app.url('/map'))
	await until(view, `!!document.querySelector('.map-pin')`)
	expect(Math.abs(Number(await view.evaluate(pinX)) - left)).toBeLessThanOrEqual(1)

	// Something unreadable there: the map shows everything again.
	await view.evaluate(`localStorage.setItem('hausmeister:map-view', '{"at":{"lat":999}}')`)
	await view.navigate('about:blank')
	await view.navigate(app.url('/map'))
	await until(view, `${pinX} === ${fitted}`)
}, 60_000)

test('two held keys move the map diagonally until they are released', async () => {
	await using app = serveApp(ADMIN, DATA)
	await using view = await openView({ width: 1280, height: 800 })
	const at = async () =>
		JSON.parse(
			String(
				await view.evaluate(
					`(() => { const r = document.querySelector('.map-pin').getBoundingClientRect(); return JSON.stringify([r.x, r.y]) })()`,
				),
			),
		) as [number, number]
	const key = (type: string, code: string) =>
		view.evaluate(
			`document.querySelector('.maplibregl-canvas').dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', bubbles: true }))`,
		)
	await view.navigate(app.url('/map'))
	await until(view, `!!document.querySelector('.map-pin')`)
	const start = await at()
	// Let the first view be stored, then count.
	await Bun.sleep(600)
	await view.evaluate(
		`(() => { window.writes = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'hausmeister:map-view') window.writes++; return set.call(this, k, v) } })()`,
	)
	await key('keydown', 'KeyD')
	await key('keydown', 'KeyS')
	await Bun.sleep(1000)
	expect(await view.evaluate('window.writes')).toBe(0)
	await key('keyup', 'KeyS')
	await key('keyup', 'KeyD')
	await Bun.sleep(600)
	const end = await at()
	// Further than one step of 100px, both ways.
	expect(start[0] - end[0]).toBeGreaterThan(110)
	expect(start[1] - end[1]).toBeGreaterThan(110)
	await Bun.sleep(500)
	expect(await at()).toEqual(end)
	expect(await view.evaluate('window.writes')).toBe(1)
}, 60_000)
