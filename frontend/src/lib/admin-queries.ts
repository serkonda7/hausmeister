import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const adminUsersQuery = () =>
	queryOptions({ queryKey: ['admin', 'users'], queryFn: () => rpc.admin.listUsers() })

export const adminInvitesQuery = () =>
	queryOptions({ queryKey: ['admin', 'invites'], queryFn: () => rpc.admin.listInvites() })

export const adminTagsQuery = () =>
	queryOptions({ queryKey: ['admin', 'tags'], queryFn: () => rpc.tags.list() })
