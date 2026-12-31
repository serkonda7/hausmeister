// The saved filters of the app's tables. No ArkType here: client and server use it.
export const SAVED_FILTER_TABLES = ['bibliography', 'items', 'sites'] as const
export type SavedFilterTable = (typeof SAVED_FILTER_TABLES)[number]

export const SAVED_FILTER_NAME_MAX = 100

/** By filter key, plus the quick search under `q`: `FilterTableValues` of solid-components. */
export type SavedFilterValues = Record<string, string | string[]>

export type SavedFilter = { name: string; values: SavedFilterValues }

/** Same keys and values, in whatever order they were picked. */
export function sameSavedValues(a: SavedFilterValues, b: SavedFilterValues): boolean {
	const key = (values: SavedFilterValues) =>
		JSON.stringify(
			Object.entries(values)
				.map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v] as const)
				.sort(([x], [y]) => (x < y ? -1 : 1)),
		)
	return key(a) === key(b)
}
