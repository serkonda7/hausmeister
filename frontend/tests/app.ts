// The browser tests' app: built once per run (preloaded by bunfig.toml), served with a stubbed session.
// Needs Chrome, Chromium or Playwright's headless shell; BUN_CHROME_PATH overrides the detected one.
import { Database } from 'bun:sqlite'
import { afterAll, beforeAll } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionUser } from 'backend/src/auth/rpc'
import { ADMIN_RIGHTS } from 'shared/src/roles/rights'
import { decodeRpc, encodeRpc, RPC_PATH } from 'shared/src/rpc'

/** The run's own files, deleted at the end: the built app and Chrome's profile. */
const temp = mkdtempSync(join(tmpdir(), 'hausmeister-test-'))
const dist = join(temp, 'dist')

const BUILD_TIMEOUT = 300_000

// Test processes started side by side build one after another: Vite refuses a second build of the
// project, and builds share the generated messages. A SQLite lock also ends with a killed process.
beforeAll(async () => {
	const root = join(import.meta.dir, '..')
	const cache = join(root, 'node_modules/.cache')
	mkdirSync(cache, { recursive: true })
	const lock = new Database(join(cache, 'test-build-lock.sqlite'))
	try {
		lock.run(`PRAGMA busy_timeout = ${BUILD_TIMEOUT}`)
		lock.run('BEGIN EXCLUSIVE')
		await Bun.$`bun run build --outDir ${dist} --emptyOutDir`.cwd(root).quiet()
	} finally {
		lock.close()
	}
}, BUILD_TIMEOUT)

afterAll(() => {
	// Chrome writes to its profile until it is gone; its last processes may take a moment.
	Bun.WebView.closeAll()
	rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

export const ADMIN: SessionUser = {
	id: 'test',
	username: 'test',
	displayName: 'Test',
	admin: true,
	rights: ADMIN_RIGHTS,
}

/** Serves the app to `user`. Procedures without an answer here or in `more` (or with an undefined one) fail with 404. */
export function serveApp(user: SessionUser, more: Record<string, unknown> = {}) {
	const answers: Record<string, unknown> = {
		'auth.session': user,
		'notifications.unread': { unread: 0 },
		'loans.overview': { mine: [], requests: [], lentOut: [] },
		'transfers.overview': { incoming: [], outgoing: [] },
		'maintenance.open': [],
		'reminders.upcoming': [],
		'search.items': { items: [], total: 0, nextCursor: null },
		'search.facets': { types: [], locations: [], owners: [], statuses: [], tags: [] },
		'savedFilters.list': [],
		'sites.list': [],
		'mapPins.list': [],
		'locations.list': [],
		'bibliography.list': [],
		...more,
	}
	const calls: { name: string; input: unknown }[] = []
	const server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(req) {
			const { pathname } = new URL(req.url)
			if (pathname.startsWith(`${RPC_PATH}/`)) {
				const name = pathname.slice(RPC_PATH.length + 1)
				calls.push({ name, input: decodeRpc(await req.text()) })
				if (answers[name] === undefined)
					return Response.json({ error: 'NOT_STUBBED' }, { status: 404 })
				return new Response(encodeRpc(answers[name]), {
					headers: { 'content-type': 'application/json' },
				})
			}
			const file = Bun.file(join(dist, pathname))
			return new Response((await file.exists()) ? file : Bun.file(join(dist, 'index.html')))
		},
	})
	return {
		/** Every procedure call, in order. */
		calls,
		url: (path: string) => new URL(path, server.url).href,
		[Symbol.asyncDispose]: () => server.stop(true),
	}
}

/** Playwright's newest headless shell, which Bun doesn't find itself; undefined leaves the choice to Bun. */
function playwrightChrome(): string | undefined {
	const installed = ['google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium']
	if (process.env.BUN_CHROME_PATH || installed.some((name) => Bun.which(name))) return undefined
	const cwd = join(homedir(), '.cache/ms-playwright')
	if (!existsSync(cwd)) return undefined
	const shells = new Bun.Glob('chromium_headless_shell-*/*/chrome-headless-shell')
	return Array.from(shells.scanSync({ cwd, absolute: true }))
		.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
		.at(-1)
}
const chromePath = playwrightChrome()

export async function openView(size: { width: number; height: number; phone?: boolean }) {
	const { width, height, phone = false } = size
	const view = new Bun.WebView({
		backend: {
			type: 'chrome',
			url: false,
			...(chromePath && { path: chromePath }),
			// Maps need WebGL2, which headless Chrome only has in software. For every view:
			// they share one browser, started with the first one's flags.
			argv: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
		},
		// Bun would leave a profile of its own behind.
		dataStore: { directory: join(temp, 'chrome') },
		width,
		height,
	})
	await view.navigate('about:blank')
	await view.cdp('Emulation.setDeviceMetricsOverride', {
		width,
		height,
		deviceScaleFactor: 1,
		mobile: phone,
	})
	if (phone) await view.cdp('Emulation.setTouchEmulationEnabled', { enabled: true })
	return view
}

/** Waits until `expression` is truthy in the page. */
export async function until(view: Bun.WebView, expression: string) {
	const end = Date.now() + 10_000
	while (!(await view.evaluate(expression))) {
		if (Date.now() > end) throw new Error(`Timed out waiting for: ${expression}`)
		await Bun.sleep(50)
	}
}

/** Opens the filter dialog of the items list. */
export async function openFilters(view: Bun.WebView) {
	const button = `document.querySelector('.items-index button[aria-haspopup="dialog"]')`
	await until(view, `!!${button}`)
	await view.evaluate(`${button}.click()`)
	await until(view, `!!document.querySelector('dialog:modal .saved-filters')`)
}

/** The button of a saved filter in the open filter dialog. */
export const savedFilter = (name: string) =>
	`document.querySelector('dialog:modal .saved-filter[title="${name}"]')`

/** Picks a saved filter in the open filter dialog. */
export async function pickSavedFilter(view: Bun.WebView, name: string) {
	await until(view, `!!${savedFilter(name)}`)
	await view.evaluate(`${savedFilter(name)}.click()`)
}
