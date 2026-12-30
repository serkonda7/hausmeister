// The user's saved filters of a FilterTable, stored on the server.
import type { FilterTableSavedFilter } from '@serkonda7/solid-components'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/solid-query'
import type { SavedFilterTable } from 'shared/src/saved-filters'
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

/** The props of a FilterTable that save its filters. */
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
	return { savedFilters, onSavedFiltersChange }
}
