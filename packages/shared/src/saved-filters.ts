// The saved filters of the app's tables. No ArkType here: client and server use it.
export const SAVED_FILTER_TABLES = ['bibliography', 'items'] as const
export type SavedFilterTable = (typeof SAVED_FILTER_TABLES)[number]

export const SAVED_FILTER_NAME_MAX = 100

/** By filter key, plus the quick search under `q`: `FilterTableValues` of solid-components. */
export type SavedFilterValues = Record<string, string | string[]>

export type SavedFilter = { name: string; values: SavedFilterValues }
