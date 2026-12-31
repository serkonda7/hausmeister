// Maintenance keys live under ["items", …], so every item write (useItemWrite) refreshes them too.
import { infiniteQueryOptions, queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const maintenanceQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'maintenance', itemId],
		queryFn: () => rpc.maintenance.list({ itemId }),
	})

export const openMaintenanceQuery = (mine: boolean) =>
	queryOptions({
		queryKey: ['items', 'maintenance-open', mine],
		queryFn: () => rpc.maintenance.open({ mine }),
	})

/** Announced or overdue tasks of the caller or of nobody (start page). */
export const todoMaintenanceQuery = () =>
	queryOptions({
		queryKey: ['items', 'maintenance-todo'],
		queryFn: () => rpc.maintenance.open({ todo: true }),
	})

export const maintenanceHistoryQuery = () =>
	infiniteQueryOptions({
		queryKey: ['items', 'maintenance-history'],
		queryFn: ({ pageParam }) => rpc.maintenance.history(pageParam ? { cursor: pageParam } : {}),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
	})

export const maintenanceCostsQuery = () =>
	queryOptions({
		queryKey: ['items', 'maintenance-costs'],
		queryFn: () => rpc.maintenance.costs(),
	})
