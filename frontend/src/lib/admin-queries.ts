import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const adminUsersQuery = () =>
	queryOptions({ queryKey: ['admin', 'users'], queryFn: () => rpc.admin.listUsers() })

export const adminRolesQuery = () =>
	queryOptions({ queryKey: ['admin', 'roles'], queryFn: () => rpc.admin.listRoles() })

export const adminInvitesQuery = () =>
	queryOptions({ queryKey: ['admin', 'invites'], queryFn: () => rpc.admin.listInvites() })

export const adminTagsQuery = () =>
	queryOptions({ queryKey: ['admin', 'tags'], queryFn: () => rpc.tags.list() })

/** Refreshes itself while the status page is open. */
export const adminStatusQuery = () =>
	queryOptions({
		queryKey: ['admin', 'status'],
		queryFn: () => rpc.admin.status(),
		refetchInterval: 10_000,
	})
