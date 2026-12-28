// Builds the app, serves it with a stubbed session and swipes in headless Chrome.
// Chrome or Chromium must be installed; BUN_CHROME_PATH overrides the detected one.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionUser } from 'backend/src/auth/rpc'
import messages from 'shared/messages/de.json'
import { ADMIN_RIGHTS } from 'shared/src/roles/rights'
import { encodeRpc, RPC_PATH } from 'shared/src/rpc'

const user: SessionUser = {
	id: 'test',
	username: 'test',
	displayName: 'Test',
	admin: true,
	rights: ADMIN_RIGHTS,
	canOpenMap: true,
	bottomNav: 'inventory',
}
const answers: Record<string, unknown> = {
	'auth.session': user,
	'notifications.unread': { unread: 0 },
}

const dist = mkdtempSync(join(tmpdir(), 'hausmeister-test-'))
let server: ReturnType<typeof Bun.serve> | undefined

beforeAll(async () => {
	await Bun.$`bun run build --outDir ${dist} --emptyOutDir`
		.cwd(join(import.meta.dir, '..'))
		.quiet()
	server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(req) {
			const { pathname } = new URL(req.url)
			if (pathname.startsWith(`${RPC_PATH}/`)) {
				const name = pathname.slice(RPC_PATH.length + 1)
				if (!(name in answers))
					return Response.json({ error: 'NOT_STUBBED' }, { status: 404 })
				return new Response(encodeRpc(answers[name]), {
					headers: { 'content-type': 'application/json' },
				})
			}
			const file = Bun.file(join(dist, pathname))
			return new Response((await file.exists()) ? file : Bun.file(join(dist, 'index.html')))
		},
	})
}, 120_000)

afterAll(async () => {
	await server?.stop(true)
	rmSync(dist, { recursive: true, force: true })
})

test('a swipe over the entries scrolls the phone menu', async () => {
	await using view = new Bun.WebView({
		backend: { type: 'chrome', url: false },
		width: 390,
		height: 500,
	})
	await view.navigate('about:blank')
	await view.cdp('Emulation.setDeviceMetricsOverride', {
		width: 390,
		height: 500,
		deviceScaleFactor: 1,
		mobile: true,
	})
	await view.cdp('Emulation.setTouchEmulationEnabled', { enabled: true })
	// This page loads no data of its own.
	await view.navigate(new URL('/scan', server!.url).href)

	const until = async (expression: string) => {
		const end = Date.now() + 10_000
		while (!(await view.evaluate(expression))) {
			if (Date.now() > end) throw new Error(`Timed out waiting for: ${expression}`)
			await Bun.sleep(50)
		}
	}
	await until(`!!document.querySelector('.tabbar button')`)
	expect(await view.evaluate(`document.querySelector('.tabbar button').textContent`)).toBe(
		messages.nav_menu,
	)
	await view.click('.tabbar button')
	await until(`!!document.querySelector('.menu-drawer[open] .nav-sidebar-link')`)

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
