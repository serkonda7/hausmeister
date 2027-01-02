// The URL state of /map, /sites, /map/new and /map/pin, and the filtering of the (already
// authorised) sites and pins. No ArkType here: validateSearch is in the entry chunk.

import type { MapPinRow } from 'shared/src/map-pins/types'
import {
	SITE_ACCESS,
	SITE_CATEGORIES,
	SITE_CHECKS,
	SITE_CONDITIONS,
	SITE_HAZARDS,
	SITE_USAGE,
	type SiteAccess,
	type SiteCategory,
	type SiteCheck,
	type SiteCondition,
	type SiteHazard,
	type SiteUsage,
} from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { id, listOf, oneOf, str } from '~/lib/search-params'

/** What the category filter offers: the family's pins count as one, too. */
export type SiteKind = SiteCategory | 'pin'
export const SITE_KINDS: readonly SiteKind[] = [...SITE_CATEGORIES, 'pin']

export type MapSearch = {
	cat?: SiteKind[]
	access?: SiteAccess[]
	cond?: SiteCondition[]
	usage?: SiteUsage[]
	/** Of a site or any of its parts. */
	hazard?: SiteHazard[]
	check?: SiteCheck[]
	q?: string
	/** Id of a site or pin: only the entries within `radius` of it. */
	near?: string
	/** In km; always given with `near`. */
	radius?: number
	/**
	 * By name unless given. `distance`: from `near`, only with it. `updated`: newest first.
	 * The map only keeps it for the list.
	 */
	sort?: SiteSort
	/** Only if it isn't the sorting's usual direction (`defaultDir`). */
	dir?: SortDir
	/** The selected entry or pin. */
	site?: string
}

const SORTS = [
	'summary',
	'category',
	'condition',
	'access',
	'usage',
	'distance',
	'updated',
] as const
type SiteSort = (typeof SORTS)[number]
type SortDir = 'asc' | 'desc'
/** Only `updated` starts from the top: the newest first. */
export const defaultDir = (sort: MapSearch['sort']): SortDir =>
	sort === 'updated' ? 'desc' : 'asc'

/** The known values of a list filter; none at all leaves the filter off. */
function choices<T extends string>(values: readonly T[], raw: unknown): T[] | undefined {
	const out = listOf(raw, values.length, (v) => oneOf(values, v))
	return out.length ? out : undefined
}

export const DEFAULT_RADIUS_KM = 10
export const MAX_RADIUS_KM = 1000

/** A number of km above 0, up to the maximum; also as text with a decimal point or comma. */
export function parseRadius(raw: unknown): number | undefined {
	const n = typeof raw === 'string' ? Number(raw.trim().replace(',', '.')) : raw
	return typeof n === 'number' && n > 0 && n <= MAX_RADIUS_KM ? n : undefined
}

export function parseMapSearch(raw: Record<string, unknown>): MapSearch {
	const near = id(raw.near)
	const wanted = oneOf(SORTS, raw.sort)
	const sort = wanted === 'distance' && !near ? undefined : wanted
	const dir = wanted === sort ? oneOf(['asc', 'desc'] as const, raw.dir) : undefined
	return {
		cat: choices(SITE_KINDS, raw.cat),
		access: choices(SITE_ACCESS, raw.access),
		cond: choices(SITE_CONDITIONS, raw.cond),
		usage: choices(SITE_USAGE, raw.usage),
		hazard: choices(SITE_HAZARDS, raw.hazard),
		check: choices(SITE_CHECKS, raw.check),
		q: str(raw.q, 100, 1),
		near,
		radius: near ? (parseRadius(raw.radius) ?? DEFAULT_RADIUS_KM) : undefined,
		sort,
		dir: dir === defaultDir(sort) ? undefined : dir,
		site: id(raw.site),
	}
}

/** What narrows the list down; `/map` and `/sites` have it in common. */
export type SiteFilterSearch = Pick<
	MapSearch,
	'q' | 'cat' | 'access' | 'cond' | 'usage' | 'hazard' | 'check' | 'near' | 'radius'
>

export const NO_FILTERS = {
	q: undefined,
	cat: undefined,
	access: undefined,
	cond: undefined,
	usage: undefined,
	hazard: undefined,
	check: undefined,
	near: undefined,
	radius: undefined,
} satisfies SiteFilterSearch

export const isNarrowed = (s: SiteFilterSearch) =>
	!!(s.q || s.cat || s.access || s.cond || s.usage || s.hazard || s.check || s.near)

/** The map and the list take this along to each other (lib/nav.ts). */
export type SiteListSearch = SiteFilterSearch & Pick<MapSearch, 'sort' | 'dir'>

export function parseSiteListSearch(raw: Record<string, unknown>): SiteListSearch {
	const { site: _site, ...search } = parseMapSearch(raw)
	return search
}

/** `patch` applied to `s`, keeping radius and sorting in line with the reference. */
export function patchSiteSearch<T extends SiteListSearch>(s: T, patch: Partial<T>): T {
	const next = { ...s, ...patch }
	if (next.near) return { ...next, radius: next.radius ?? DEFAULT_RADIUS_KM }
	const unsorted = next.sort === 'distance'
	return {
		...next,
		radius: undefined,
		sort: unsorted ? undefined : next.sort,
		dir: unsorted ? undefined : next.dir,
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
		if (s.usage && !(site.usage && s.usage.includes(site.usage))) return false
		if (s.hazard && !site.hazards.some((h) => s.hazard?.includes(h))) return false
		if (s.check && !s.check.includes(site.unconfirmed ? 'unconfirmed' : 'confirmed'))
			return false
		return !!found?.has(site.id) || matchesWords(s.q, searchText(site))
	})
}

/** Of a pin only its kind can be filtered: any filter about sites leaves the pins out. */
export function filterPins(
	pins: readonly MapPinRow[],
	s: SiteFilterSearch,
	searchText: (pin: MapPinRow) => string,
): MapPinRow[] {
	if (s.access || s.cond || s.usage || s.hazard || s.check) return []
	if (s.cat && !s.cat.includes('pin')) return []
	return pins.filter((pin) => matchesWords(s.q, searchText(pin)))
}
