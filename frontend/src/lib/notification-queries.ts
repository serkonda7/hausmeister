// Query options for the inbox (key ["notifications", …]).
// Invalidate it after writes that may notify the caller or change what they read.
import { infiniteQueryOptions, queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const unreadNotificationsQuery = () =>
	queryOptions({
		queryKey: ['notifications', 'unread'],
		queryFn: () => rpc.notifications.unread(),
		refetchInterval: 120_000,
	})

export const notificationsQuery = () =>
	infiniteQueryOptions({
		queryKey: ['notifications', 'list'],
		queryFn: ({ pageParam }) => rpc.notifications.list(pageParam ? { cursor: pageParam } : {}),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
	})
