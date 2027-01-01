// Where the map page was left, so that it opens there again, also after a reload.
import type { MapPoint } from '~/components/map/types'

type MapView = {
	at: MapPoint & { zoom: number }
	/** The filters it was left with, as text; others show other entries. */
	filters: string
	/** The entry selected then. */
	site?: string
}

const VIEW_KEY = 'hausmeister:map-view'

const within = (value: unknown, min: number, max: number) =>
	typeof value === 'number' && value >= min && value <= max

function readView(): MapView | undefined {
	try {
		const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as MapView | null
		// MapLibre throws on an invalid position.
		if (
			saved &&
			within(saved.at?.lat, -90, 90) &&
			within(saved.at.lng, -180, 180) &&
			within(saved.at.zoom, 0, 24)
		)
			return saved
	} catch {
		// Storage blocked or invalid JSON: the map finds its own view.
	}
}

// One per browser tab; the storage is what a newly opened one starts with.
let left = readView()

export const rememberMapView = (view: MapView) => {
	left = view
	try {
		localStorage.setItem(VIEW_KEY, JSON.stringify(view))
	} catch {
		// Storage blocked or full: the view lasts until the page reloads.
	}
}
/** The next map shows everything: after an import its new entries. */
export const forgetMapView = () => {
	left = undefined
	try {
		localStorage.removeItem(VIEW_KEY)
	} catch {
		// Storage blocked: nothing was saved.
	}
}

/** Where to open the map with these filters; undefined if it should find its own view. */
export function lastMapView(filters: string, site: string | undefined) {
	// A link to another entry is about that entry.
	return left?.filters === filters && (!site || site === left.site) ? left.at : undefined
}
