// Where the map page was left, so that it opens there again while the app runs.
import type { MapPoint } from '~/components/map/types'

type MapView = {
	at: MapPoint & { zoom: number }
	/** The filters it was left with, as text; others show other entries. */
	filters: string
	/** The entry selected then. */
	site?: string
}

// One per browser tab.
let left: MapView | undefined

export const rememberMapView = (view: MapView) => {
	left = view
}
/** The next map shows everything: after an import its new entries. */
export const forgetMapView = () => {
	left = undefined
}

/** Where to open the map with these filters; undefined if it should find its own view. */
export function lastMapView(filters: string, site: string | undefined) {
	// A link to another entry is about that entry.
	return left?.filters === filters && (!site || site === left.site) ? left.at : undefined
}
