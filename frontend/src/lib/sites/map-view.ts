// Where the map page was left, so that it opens there again, also after a reload.
import type { MapPoint } from '~/components/map/types'
import type { MapSearch } from './list-search'

type MapView = {
	at: MapPoint & { zoom: number }
	/** The filters it was left with, as text; others show other entries. */
	filters: string
	/** The entry selected then. */
	site?: string
}

const VIEW_KEY = 'hausmeister:map-view'

/** The filters as text; selecting an entry doesn't change it. */
export const filtersText = ({ q, cat, access, cond, check, near, radius }: MapSearch) =>
	JSON.stringify([q, cat, access, cond, check, near, radius])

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

let saving: ReturnType<typeof setTimeout> | undefined

/** Stored only once the map rests: held keys report a new view several times a second. */
export const rememberMapView = (view: MapView) => {
	left = view
	clearTimeout(saving)
	saving = setTimeout(() => {
		try {
			localStorage.setItem(VIEW_KEY, JSON.stringify(view))
		} catch {
			// Storage blocked or full: the view lasts until the page reloads.
		}
	}, 400)
}
/** The next map without filters opens where the last one was left, whatever its filters. */
export const keepMapView = () => {
	if (left) rememberMapView({ at: left.at, filters: filtersText({}) })
}
/** The next map shows everything: after an import its new entries. */
export const forgetMapView = () => {
	left = undefined
	clearTimeout(saving)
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
