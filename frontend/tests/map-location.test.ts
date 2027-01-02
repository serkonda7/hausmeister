// The device's live position and direction on the map page (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { compassHeading } from '../src/components/map/device-tracker'
import { ADMIN, openView, serveApp, until } from './app'

const LOCATE = `.site-map-controls button[aria-label="${messages.map_locate}"]`
const DOT = `document.querySelector('.map-position')`
const ARROW = `document.querySelector('.map-heading')`
const DOT_X = `${DOT}.getBoundingClientRect().x`

test('the heading follows the top of the screen', () => {
	const android = { absolute: true, alpha: 90, beta: 30 }
	expect(compassHeading(android, 0)).toBe(270)
	expect(compassHeading(android, 90)).toBe(0)
	expect(compassHeading({ ...android, beta: 100 }, 0)).toBe(90)
	expect(compassHeading({ ...android, absolute: false }, 0)).toBeUndefined()
	expect(compassHeading({ absolute: true, alpha: null, beta: null }, 0)).toBeUndefined()
	const safari = { absolute: false, alpha: 12, beta: 0 }
	expect(compassHeading({ ...safari, webkitCompassHeading: 350 }, 90)).toBe(80)
	expect(compassHeading({ ...safari, webkitCompassHeading: -1 }, 0)).toBeUndefined()
})

test('the position moves along with an arrow, without moving the map again', async () => {
	await using app = serveApp(ADMIN)
	await using view = await openView({ width: 390, height: 844, phone: true })
	await view.navigate(app.url('/map'))
	await until(view, `!!document.querySelector('${LOCATE}')`)
	await view.evaluate(`(() => {
		window.cleared = []
		let id = 0
		navigator.geolocation.watchPosition = (found, failed) => {
			window.found = (latitude, longitude, heading) => found({ coords: { latitude, longitude, heading } })
			window.failed = (code) => failed({ code, PERMISSION_DENIED: 1 })
			return ++id
		}
		navigator.geolocation.clearWatch = (i) => window.cleared.push(i)
	})()`)
	await view.click(LOCATE)

	// Standing without a compass: no arrow.
	await view.evaluate(`found(48, 11, null)`)
	await until(view, `!!${DOT} && Math.abs(${DOT_X} + 8 - innerWidth / 2) < 3`)
	expect(await view.evaluate(`${ARROW}.hidden`)).toBe(true)

	// Walking: its direction, until the compass knows where the device points.
	const before = Number(await view.evaluate(DOT_X))
	await view.evaluate(`found(48, 11.005, 90)`)
	await until(view, `${DOT_X} > ${before + 5}`)
	expect(await view.evaluate(`!${ARROW}.hidden && ${ARROW}.style.rotate`)).toBe('90deg')
	await view.evaluate(
		`dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { absolute: true, alpha: 315, beta: 0, gamma: 0 }))`,
	)
	expect(await view.evaluate(`${ARROW}.style.rotate`)).toBe('45deg')
	await Bun.sleep(500)
	expect(Number(await view.evaluate(DOT_X))).toBeGreaterThan(before + 5)
	if (process.env.SHOT) await Bun.write(process.env.SHOT, await view.screenshot())

	// A later gap is no failure, a withdrawn permission is.
	await view.evaluate(`failed(3)`)
	const note = `document.querySelector('.site-map-notes').textContent.includes('${messages.map_locate_failed}')`
	expect(await view.evaluate(note)).toBe(false)

	// The device is only followed while the page is visible.
	const visibility = (hidden: boolean) =>
		view.evaluate(`(() => {
			Object.defineProperty(document, 'hidden', { configurable: true, value: ${hidden} })
			document.dispatchEvent(new Event('visibilitychange'))
		})()`)
	await visibility(true)
	expect(await view.evaluate(`cleared.join()`)).toBe('1')
	await visibility(false)

	await view.evaluate(`failed(1)`)
	await until(view, note)
	expect(await view.evaluate(`cleared.join()`)).toBe('1,2')
}, 60_000)
