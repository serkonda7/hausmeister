// Swipes in headless Chrome (tests/app.ts).
import { expect, test } from 'bun:test'
import messages from 'shared/messages/de.json'
import { ADMIN, openView, serveApp, until } from './app'

test('a swipe over the entries scrolls the phone menu', async () => {
	await using app = serveApp(ADMIN)
	await using view = await openView({ width: 390, height: 500, phone: true })
	// This page loads no data of its own.
	await view.navigate(app.url('/scan'))

	await until(view, `!!document.querySelector('.tabbar button')`)
	expect(await view.evaluate(`document.querySelector('.tabbar button').textContent`)).toBe(
		messages.nav_menu,
	)
	await view.click('.tabbar button')
	await until(view, `!!document.querySelector('.menu-drawer[open] .nav-sidebar-link')`)

	const footerVisible = () =>
		view.evaluate(`(() => {
			const footer = document.querySelector('.menu-drawer .nav-sidebar-footer')
			return footer.getBoundingClientRect().bottom <= innerHeight
		})()`)
	expect(await footerVisible()).toBe(false)

	const touch = (type: string, y?: number) =>
		view.cdp('Input.dispatchTouchEvent', {
			type,
			touchPoints: y === undefined ? [] : [{ x: 120, y }],
		})
	// Enough swipes for a long menu; each one starts on the entries.
	for (let swipe = 0; swipe < 5; swipe++) {
		await touch('touchStart', 400)
		for (let y = 390; y >= 100; y -= 10) {
			await touch('touchMove', y)
			await Bun.sleep(8)
		}
		await touch('touchEnd')
	}
	await Bun.sleep(300)
	expect(await footerVisible()).toBe(true)
}, 60_000)
