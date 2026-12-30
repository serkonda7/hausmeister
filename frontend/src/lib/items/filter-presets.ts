// The items list's saved filters: ItemsSearch <-> the string values stored on the server
// (shared/src/saved-filters.ts). Sorting and view are not part of a preset.
import type { SavedFilterValues } from 'shared/src/saved-filters'
import { type ItemsSearch, parseItemsSearch, patchSearch } from './list-search'

/** The search text and filters of `s`. Attribute filters are JSON, which keeps numbers and booleans apart from text. */
export function toPresetValues(s: ItemsSearch): SavedFilterValues {
	const { sort: _sort, view: _view, ...filters } = patchSearch(s, {})
	const out: SavedFilterValues = {}
	for (const [key, value] of Object.entries(filters)) {
		if (Array.isArray(value))
			out[key] = value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
		else out[key] = String(value)
	}
	return out
}

function parseJson(raw: string): unknown {
	try {
		return JSON.parse(raw)
	} catch {
		return undefined
	}
}

/** Stored values -> search, by the same rules as a link: whatever is invalid is dropped. */
export function fromPresetValues(values: SavedFilterValues): ItemsSearch {
	const attr = [values.attr ?? []].flat().map(parseJson)
	return patchSearch(parseItemsSearch({ ...values, attr }), { sort: undefined, view: undefined })
}

/** Same search text and filters, in whatever order they were picked. */
export function samePreset(a: ItemsSearch, b: ItemsSearch): boolean {
	const key = (s: ItemsSearch) =>
		JSON.stringify(
			Object.entries(toPresetValues(s))
				.map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v] as const)
				.sort(([x], [y]) => (x < y ? -1 : 1)),
		)
	return key(a) === key(b)
}

/**
 * Drops what the chosen type no longer has, which the server would refuse.
 * `fields` are the type's current fields, or null if the type is gone.
 */
export function dropOutdated(
	s: ItemsSearch,
	fields: readonly { key: string; hidden?: boolean }[] | null,
): ItemsSearch {
	if (!fields) return patchSearch(s, { type: undefined })
	const keys = new Set(fields.filter((f) => !f.hidden).map((f) => f.key))
	return patchSearch(s, { attr: s.attr?.filter((a) => keys.has(a.key)) })
}
