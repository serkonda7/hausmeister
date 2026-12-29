// The app's two areas: the household ("Hausmeister") and history and urbex ("Spürnase", `spurnase` in code and URLs).
// The URL decides the area; pages both share keep the one the user came from.
// The beforeLoad of "/" imports this file, so it is in the initial bundle: keep it small.
import { type Caller, can } from 'shared/src/roles/rights'
import { createSignal } from 'solid-js'

export type Area = 'hausmeister' | 'spurnase'

const SPURNASE_PATHS = ['/spurnase', '/map', '/sites', '/bibliography']
const NEUTRAL_PATHS = ['/account', '/notifications', '/admin']

/** Whether `pathname` is the page `to` or below it ("/" only matches itself). */
export function isActivePath(pathname: string, to: string): boolean {
	if (to === '/') return pathname === '/'
	return pathname === to || pathname.startsWith(`${to}/`)
}

/** The area a page belongs to; undefined for the pages both share. */
function areaOfPath(pathname: string): Area | undefined {
	const within = (paths: readonly string[]) => paths.some((p) => isActivePath(pathname, p))
	if (within(SPURNASE_PATHS)) return 'spurnase'
	return within(NEUTRAL_PATHS) ? undefined : 'hausmeister'
}

const AREA_KEY = 'hausmeister:area'

// sessionStorage is this tab's own area, so a reload ignores what other tabs did
// meanwhile; localStorage is what a newly opened app starts with.
const STORES = ['sessionStorage', 'localStorage'] as const

function readArea(): Area | undefined {
	for (const store of STORES) {
		try {
			const stored = window[store].getItem(AREA_KEY)
			if (stored === 'hausmeister' || stored === 'spurnase') return stored
		} catch {
			// Storage blocked: start with the default.
		}
	}
}

// One per browser tab.
const [lastArea, setLastArea] = createSignal(readArea())

export function rememberArea(area: Area) {
	setLastArea(area)
	for (const store of STORES) {
		try {
			window[store].setItem(AREA_KEY, area)
		} catch {
			// Storage blocked: the area lasts until the page reloads.
		}
	}
}

/** Whether the user may switch areas; without the map there is only the household. */
export const hasSpurnase = (user: Caller) => can(user, 'map.read')

/** The area `pathname` is shown in; without a path, the one last used. */
export function areaFor(user: Caller, pathname?: string): Area {
	if (!hasSpurnase(user)) return 'hausmeister'
	return (
		(pathname === undefined ? undefined : areaOfPath(pathname)) ??
		lastArea() ??
		(can(user, 'items.read') ? 'hausmeister' : 'spurnase')
	)
}

let running = false

/** The shell calls this once it shows: from then on "/" is the household's start page. */
export function markAppRunning() {
	running = true
}

/** Whether "/" is the page the app is being opened with, so it leads to the area last used. */
export const isAppStart = () => !running
