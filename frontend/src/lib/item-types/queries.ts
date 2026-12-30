// TanStack Query options for item types (loaders: ensureQueryData; components: useQuery).
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const itemTypesQuery = (includeArchived = true) =>
	queryOptions({
		queryKey: ['item-types', 'list', { includeArchived }],
		queryFn: () => rpc.itemTypes.list({ includeArchived }),
	})

export const itemTypeQuery = (id: string) =>
	queryOptions({
		queryKey: ['item-types', 'detail', id],
		queryFn: () => rpc.itemTypes.get({ id }),
	})

/** Succeeds once the server can deliver this Tabler icon; fails for unknown names. */
export const typeIconQuery = (name: string) =>
	queryOptions({
		queryKey: ['item-types', 'icon', name],
		queryFn: () => rpc.itemTypes.loadIcon({ name }),
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	})

export const pickerUsersQuery = () =>
	queryOptions({
		queryKey: ['item-types', 'picker-users'],
		queryFn: () => rpc.itemTypes.pickerUsers(),
		staleTime: 5 * 60_000,
	})
