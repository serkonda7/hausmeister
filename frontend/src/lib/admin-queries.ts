import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const adminUsersQuery = () =>
	queryOptions({ queryKey: ['admin', 'users'], queryFn: () => rpc.admin.listUsers() })

export const adminUserOptionsQuery = () =>
	queryOptions({
		queryKey: ['admin', 'user-options'],
		queryFn: () => rpc.admin.listUserOptions(),
	})

export const adminInvitesQuery = () =>
	queryOptions({ queryKey: ['admin', 'invites'], queryFn: () => rpc.admin.listInvites() })

export const adminGroupsQuery = () =>
	queryOptions({ queryKey: ['admin', 'groups'], queryFn: () => rpc.admin.listGroups() })

export const adminTagsQuery = () =>
	queryOptions({ queryKey: ['admin', 'tags'], queryFn: () => rpc.tags.list() })
