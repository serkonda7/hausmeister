// The URL state of /map and /map/new, and the filtering of the (already
// authorised) site list. No ArkType here: validateSearch is in the entry chunk.

import { SITE_CATEGORIES, type SiteCategory, siteStatus } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { id, listOf, oneOf, str } from '~/lib/search-params'

export const MAP_STATUS = ['visited', 'planned'] as const

export type MapSearch = {
	status?: (typeof MAP_STATUS)[number]
	cat?: SiteCategory[]
	q?: string
	/** Sorted by name unless `distance`. */
	sort?: 'distance'
	/** Phones show the map or the list. */
	view?: 'list'
	/** The selected entry. */
	site?: string
}

export function parseMapSearch(raw: Record<string, unknown>): MapSearch {
	const cat = listOf(raw.cat, SITE_CATEGORIES.length, (v) => oneOf(SITE_CATEGORIES, v))
	return {
		status: oneOf(MAP_STATUS, raw.status),
		cat: cat.length ? cat : undefined,
		q: str(raw.q, 100, 1),
		sort: oneOf(['distance'] as const, raw.sort),
		view: oneOf(['list'] as const, raw.view),
		site: id(raw.site),
	}
}

export type NewSiteSearch = { lat?: number; lng?: number }

function coordinate(raw: unknown, max: number) {
	const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
	return typeof n === 'number' && Math.abs(n) <= max ? n : undefined
}

/** A spot picked on the map; both or nothing. */
export function parseNewSiteSearch(raw: Record<string, unknown>): NewSiteSearch {
	const lat = coordinate(raw.lat, 90)
	const lng = coordinate(raw.lng, 180)
	return lat === undefined || lng === undefined ? {} : { lat, lng }
}

/** `gone` entries show under "all" only. */
export function filterSites(sites: readonly SiteListRow[], s: MapSearch): SiteListRow[] {
	const words = s.q?.toLocaleLowerCase('de').split(/\s+/).filter(Boolean) ?? []
	return sites.filter((site) => {
		if (s.status && siteStatus(site) !== s.status) return false
		if (s.cat && !s.cat.includes(site.category)) return false
		if (!words.length) return true
		const text = `${site.name} ${site.summary ?? ''}`.toLocaleLowerCase('de')
		return words.every((w) => text.includes(w))
	})
}

/** Great circle distance in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
	const rad = Math.PI / 180
	const dLat = (b.lat - a.lat) * rad
	const dLng = (b.lng - a.lng) * rad
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
	return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}
