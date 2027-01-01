// The user's saved filters of a FilterTable, stored on the server.
import type { FilterTableSavedFilter } from '@serkonda7/solid-components'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/solid-query'
import { m } from 'shared/src/paraglide/messages'
import { SAVED_FILTER_NAME_MAX, type SavedFilterTable } from 'shared/src/saved-filters'
import { createMemo } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'

export const savedFiltersQuery = (table: SavedFilterTable) =>
	queryOptions({
		queryKey: ['savedFilters', table],
		queryFn: () => rpc.savedFilters.list({ table }),
	})

/** The user's saved filters; `filterProps` are those of a FilterTable that save its filters. */
export function useSavedFilters(
	table: SavedFilterTable,
	query = useQuery(() => savedFiltersQuery(table)),
) {
	const qc = useQueryClient()
	const data = steadyData(query)
	/** Copies: a picked filter becomes the applied one, which a refetch must not change. */
	const savedFilters = createMemo((): FilterTableSavedFilter[] =>
		(data() ?? []).map((f) => ({ name: f.name, values: structuredClone(unwrap(f.values)) })),
	)

	/** Sends only what changed, so filters saved on another device meanwhile stay. False if it failed. */
	async function onSavedFiltersChange(next: FilterTableSavedFilter[]) {
		const before = savedFilters()
		const { queryKey } = savedFiltersQuery(table)
		const changed = next.filter((f) => !before.includes(f))
		const removed = before.filter((f) => !next.some((n) => n.name === f.name))
		// An answer already on its way may be older than the write.
		await qc.cancelQueries({ queryKey })
		qc.setQueryData(
			queryKey,
			next.map(({ name, values }) => ({ name, values })),
		)
		const done = await runAction(() =>
			Promise.all([
				...changed.map(({ name, values }) =>
					rpc.savedFilters.save({ table, name, values }),
				),
				...removed.map(({ name }) => rpc.savedFilters.delete({ table, name })),
			]),
		)
		await qc.invalidateQueries({ queryKey })
		return done !== undefined
	}
	const filterProps = {
		/** None until the list is here: saving would silently replace a filter of the same name. */
		get savedFilters() {
			return data() && savedFilters()
		},
		onSavedFiltersChange,
		savedFilterNameMaxLength: SAVED_FILTER_NAME_MAX,
	}
	/** Set if there is no list to show; a failed refresh keeps the one loaded before. */
	const loadError = () =>
		query.isError && !data() ? m.filter_table_saved_load_failed() : undefined
	return { savedFilters, onSavedFiltersChange, filterProps, loadError }
}

const recentKey = (table: SavedFilterTable) => `hm.recentFilters.${table}`

/** The names of the saved filters used last on this device, the latest first. */
export function recentSavedFilters(table: SavedFilterTable): string[] {
	try {
		const names: unknown = JSON.parse(localStorage.getItem(recentKey(table)) ?? '[]')
		if (Array.isArray(names)) return names.filter((n) => typeof n === 'string')
	} catch {
		// Storage may be unavailable or contain invalid JSON.
	}
	return []
}

export function rememberSavedFilter(table: SavedFilterTable, name: string) {
	const names = [name, ...recentSavedFilters(table).filter((n) => n !== name)].slice(0, 20)
	try {
		localStorage.setItem(recentKey(table), JSON.stringify(names))
	} catch {
		// The chips are then in alphabetical order.
	}
}
