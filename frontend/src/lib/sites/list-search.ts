// The URL state of /map, /sites and /map/new, and the filtering of the (already
// authorised) site list. No ArkType here: validateSearch is in the entry chunk.

import {
	SITE_ACCESS,
	SITE_CATEGORIES,
	SITE_CHECKS,
	SITE_CONDITIONS,
	type SiteAccess,
	type SiteCategory,
	type SiteCheck,
	type SiteCondition,
} from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { id, listOf, oneOf, str } from '~/lib/search-params'

export type MapSearch = {
	cat?: SiteCategory[]
	access?: SiteAccess[]
	cond?: SiteCondition[]
	check?: SiteCheck[]
	q?: string
	/** Sorted by name unless given. `updated`: newest first. */
	sort?: 'distance' | 'updated'
	/** Phones show the map or the list. */
	view?: 'list'
	/** The selected entry or pin. */
	site?: string
}

/** The known values of a list filter; none at all leaves the filter off. */
function choices<T extends string>(values: readonly T[], raw: unknown): T[] | undefined {
	const out = listOf(raw, values.length, (v) => oneOf(values, v))
	return out.length ? out : undefined
}

export function parseMapSearch(raw: Record<string, unknown>): MapSearch {
	return {
		cat: choices(SITE_CATEGORIES, raw.cat),
		access: choices(SITE_ACCESS, raw.access),
		cond: choices(SITE_CONDITIONS, raw.cond),
		check: choices(SITE_CHECKS, raw.check),
		q: str(raw.q, 100, 1),
		sort: oneOf(['distance', 'updated'] as const, raw.sort),
		view: oneOf(['list'] as const, raw.view),
		site: id(raw.site),
	}
}

/** What narrows the list down; `/map` and `/sites` have it in common. */
export type SiteFilterSearch = Pick<MapSearch, 'q' | 'cat' | 'access' | 'cond' | 'check'>

export const NO_FILTERS = {
	q: undefined,
	cat: undefined,
	access: undefined,
	cond: undefined,
	check: undefined,
} satisfies SiteFilterSearch

export type SiteListSearch = SiteFilterSearch & Pick<MapSearch, 'sort'>

export function parseSiteListSearch(raw: Record<string, unknown>): SiteListSearch {
	const { view: _view, site: _site, ...search } = parseMapSearch(raw)
	return search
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

/** Whether `text` has every word of the search box's `q`. */
export function matchesWords(q: string | undefined, text: string) {
	const words = q?.toLocaleLowerCase('de').split(/\s+/).filter(Boolean) ?? []
	const inText = words.length ? text.toLocaleLowerCase('de') : ''
	return words.every((w) => inText.includes(w))
}

/**
 * `searchText` is what `q` looks in; the caller builds it, so that the labels
 * stay out of the entry chunk. `found` are the ids the server's search matched
 * for `q`; they count as matches, too.
 */
export function filterSites(
	sites: readonly SiteListRow[],
	s: SiteFilterSearch,
	searchText: (site: SiteListRow) => string,
	found?: ReadonlySet<string>,
): SiteListRow[] {
	return sites.filter((site) => {
		if (s.cat && !s.cat.includes(site.category)) return false
		if (s.access && !(site.access && s.access.includes(site.access))) return false
		if (s.cond && !(site.condition && s.cond.includes(site.condition))) return false
		if (s.check && !s.check.includes(site.unconfirmed ? 'unconfirmed' : 'confirmed'))
			return false
		return !!found?.has(site.id) || matchesWords(s.q, searchText(site))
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
