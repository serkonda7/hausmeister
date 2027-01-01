// The saved filters of the map and the list of entries: search <-> the string values
// stored on the server. Sorting and the selected entry are not part of a preset.
import type { SavedFilterValues } from 'shared/src/saved-filters'
import { NO_FILTERS, parseMapSearch, type SiteFilterSearch } from './list-search'

const KEYS = Object.keys(NO_FILTERS) as (keyof SiteFilterSearch)[]

export function toSiteValues(s: SiteFilterSearch): SavedFilterValues {
	const out: SavedFilterValues = {}
	for (const key of KEYS) {
		const value = s[key]
		if (value !== undefined) out[key] = Array.isArray(value) ? [...value] : String(value)
	}
	return out
}

/** Stored values -> all filters, by the same rules as a link: whatever is invalid is dropped. */
export function fromSiteValues(values: SavedFilterValues): SiteFilterSearch {
	const { site: _site, sort: _sort, dir: _dir, ...filters } = parseMapSearch(values)
	return { ...NO_FILTERS, ...filters }
}
