// TanStack Query options for items, locations, tags, search and history
// (loaders: ensureQueryData; components: useQuery). Invalidate ["items"] after
// item writes, ["locations"] / ["tags"] after theirs.
import { infiniteQueryOptions, queryOptions } from '@tanstack/solid-query'
import type { SearchFilters, SearchItemsInput } from 'shared/src/items/inputs'
import type { HistoryPage } from 'shared/src/items/types'
import { rpc } from '~/lib/rpc'

export const itemSearchQuery = (input: SearchItemsInput) =>
	queryOptions({
		queryKey: ['items', 'search', input],
		queryFn: () => rpc.search.items(input),
	})

/** Paged list (keyset cursor) for "load more" / infinite scroll. Same input as itemSearchQuery minus cursor. */
export const itemListQuery = (input: Omit<SearchItemsInput, 'cursor'>) =>
	infiniteQueryOptions({
		queryKey: ['items', 'list', input],
		queryFn: ({ pageParam }) =>
			rpc.search.items({ ...input, ...(pageParam ? { cursor: pageParam } : {}) }),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
	})

export const itemFacetsQuery = (filters: SearchFilters) =>
	queryOptions({
		queryKey: ['items', 'facets', filters],
		queryFn: () => rpc.search.facets(filters),
	})

export const fieldSuggestionsQuery = (typeId: string) =>
	queryOptions({
		queryKey: ['items', 'fieldSuggestions', typeId],
		queryFn: () => rpc.items.fieldSuggestions({ typeId }),
	})

export const itemQuery = (id: string) =>
	queryOptions({
		queryKey: ['items', 'detail', id],
		queryFn: () => rpc.items.get({ id }),
	})

export const itemGrantsQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'grants', itemId],
		queryFn: () => rpc.items.listGrants({ itemId }),
	})

/** An item's history, newest first, 20 entries per page. */
export const itemHistoryPagesQuery = (itemId: string) =>
	infiniteQueryOptions({
		queryKey: ['items', 'history-pages', itemId],
		queryFn: ({ pageParam }) =>
			rpc.history.forItem({ itemId, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }),
		initialPageParam: null as string | null,
		getNextPageParam: (last: HistoryPage) => last.nextCursor,
	})

export const locationsQuery = () =>
	queryOptions({ queryKey: ['locations', 'tree'], queryFn: () => rpc.locations.list() })

export const locationQuery = (id: string) =>
	queryOptions({
		queryKey: ['locations', 'detail', id],
		queryFn: () => rpc.locations.get({ id }),
	})

export const tagsQuery = () =>
	queryOptions({ queryKey: ['tags', 'list'], queryFn: () => rpc.tags.list() })

/** Owner and grantee candidates (admin/member only). */
export const principalsQuery = () =>
	queryOptions({
		queryKey: ['items', 'principals'],
		queryFn: () => rpc.items.principals(),
		staleTime: 5 * 60_000,
	})
