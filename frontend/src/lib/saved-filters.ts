// The user's saved filters of a FilterTable, stored on the server.
import type { FilterTableSavedFilter, FilterTableValues } from '@serkonda7/solid-components'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/solid-query'
import type { SavedFilterTable } from 'shared/src/saved-filters'
import { createMemo } from 'solid-js'
import { unwrap } from 'solid-js/store'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export const savedFiltersQuery = (table: SavedFilterTable) =>
	queryOptions({
		queryKey: ['savedFilters', table],
		queryFn: () => rpc.savedFilters.list({ table }),
	})

/** The props of a FilterTable that save its filters. */
export function useSavedFilters(table: SavedFilterTable) {
	const qc = useQueryClient()
	const q = useQuery(() => savedFiltersQuery(table))
	/** Copies: a picked filter becomes the applied one, which a refetch must not change. */
	const savedFilters = createMemo((): FilterTableSavedFilter[] =>
		(q.data ?? []).map((f) => ({ name: f.name, values: structuredClone(unwrap(f.values)) })),
	)

	/** Sends only what changed, so filters saved on another device meanwhile stay. */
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
		await runAction(() =>
			Promise.all([
				...changed.map(({ name, values }) =>
					rpc.savedFilters.save({ table, name, values }),
				),
				...removed.map(({ name }) => rpc.savedFilters.delete({ table, name })),
			]),
		)
		await qc.invalidateQueries({ queryKey })
	}
	return { savedFilters, onSavedFiltersChange }
}

const same = (a: FilterTableValues[string], b: FilterTableValues[string] | undefined) =>
	Array.isArray(a) && Array.isArray(b)
		? a.length === b.length && a.every((value) => b.includes(value))
		: a === b

/** Whether the saved filter is the one applied, whatever the order of its values. */
export const isApplied = (filter: FilterTableSavedFilter, values: FilterTableValues) =>
	Object.keys(filter.values).length === Object.keys(values).length &&
	Object.entries(filter.values).every(([key, value]) => same(value, values[key]))
