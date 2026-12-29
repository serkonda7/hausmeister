// The areas Hausmeister and Spürnase (src/lib/area.ts) in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

const WIDE = { width: 1200, height: 800 }
const SWITCHER = '.sidebar-corner .area-switcher'
const TAB_ICON = `document.querySelector('link[rel="icon"][type="image/svg+xml"]').getAttribute('href')`
const at = (path: string) => `location.pathname === '${path}' && !!document.querySelector('.shell')`

/** Opens `path` as a new tab would, with `area` left behind by an earlier one. */
async function coldStart(view: Bun.WebView, url: (path: string) => string, area: string) {
	// A static file of the same origin: it doesn't start the app.
	await view.navigate(url('/manifest.webmanifest'))
	await view.evaluate(
		`sessionStorage.clear(), localStorage.setItem('hausmeister:area', '${area}')`,
	)
	await view.navigate(url('/'))
}

test('"/" opens the area last used, and is the start page of Hausmeister afterwards', async () => {
	await using app = serveApp(ADMIN)
	await using view = await openView(WIDE)
	await coldStart(view, app.url, 'spurnase')
	await until(view, at('/spurnase'))
	expect(await view.evaluate(`document.documentElement.dataset.area`)).toBe('spurnase')
	expect(await view.evaluate(`document.querySelector('${SWITCHER}').textContent`)).toBe(
		messages.area_spurnase,
	)
	expect(await view.evaluate(TAB_ICON)).toBe('/spurnase.svg')

	await view.click(SWITCHER)
	await until(view, `!!document.querySelector('.dropdown-menu:popover-open')`)
	await view.evaluate(`[...document.querySelectorAll('.dropdown-menu:popover-open button')]
		.find((b) => b.textContent.includes('${messages.area_hausmeister}')).click()`)
	await until(view, at('/'))
	await until(view, `document.documentElement.dataset.area === 'hausmeister'`)
	await until(view, `${TAB_ICON} === '/favicon.svg'`)
	await Bun.sleep(300)
	expect(await view.evaluate(`location.pathname`)).toBe('/')

	// Another tab's area doesn't matter to a reload of this one.
	await view.evaluate(`localStorage.setItem('hausmeister:area', 'spurnase'), location.reload()`)
	await Bun.sleep(300)
	await until(view, at('/'))
	expect(await view.evaluate(`document.documentElement.dataset.area`)).toBe('hausmeister')
}, 60_000)

test('on phones the top bar switches the area', async () => {
	await using app = serveApp(ADMIN)
	await using view = await openView({ width: 390, height: 700, phone: true })
	await view.navigate(app.url('/spurnase'))
	await until(view, at('/spurnase'))
	await view.click('.area-switcher-mobile')
	await until(view, `!!document.querySelector('.dropdown-menu:popover-open')`)
	await view.evaluate(`[...document.querySelectorAll('.dropdown-menu:popover-open button')]
		.find((b) => b.textContent.includes('${messages.area_hausmeister}')).click()`)
	await until(view, at('/'))
	expect(await view.evaluate(`document.querySelector('.area-switcher-mobile').textContent`)).toBe(
		messages.area_hausmeister,
	)
}, 60_000)

test('without access to the map there is only Hausmeister', async () => {
	await using app = serveApp({
		...ADMIN,
		admin: false,
		rights: { ...ADMIN.rights, map: 'none' },
	})
	await using view = await openView(WIDE)
	await coldStart(view, app.url, 'spurnase')
	await until(view, at('/'))
	expect(await view.evaluate(`document.querySelectorAll('.area-switcher').length`)).toBe(0)
	expect(
		await view.evaluate(`document.querySelector('.sidebar-corner .brand').textContent`),
	).toBe(messages.app_name)
}, 60_000)
