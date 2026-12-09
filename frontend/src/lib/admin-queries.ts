import { queryOptions } from '@tanstack/solid-query'
import {
	adminListGroups,
	adminListInvites,
	adminListUserOptions,
	adminListUsers,
} from 'backend/src/admin/functions'
import { listTagsFn } from 'backend/src/tags/functions'

export const adminUsersQuery = () =>
	queryOptions({ queryKey: ['admin', 'users'], queryFn: () => adminListUsers() })

export const adminUserOptionsQuery = () =>
	queryOptions({ queryKey: ['admin', 'user-options'], queryFn: () => adminListUserOptions() })

export const adminInvitesQuery = () =>
	queryOptions({ queryKey: ['admin', 'invites'], queryFn: () => adminListInvites() })

export const adminGroupsQuery = () =>
	queryOptions({ queryKey: ['admin', 'groups'], queryFn: () => adminListGroups() })

export const adminTagsQuery = () =>
	queryOptions({ queryKey: ['admin', 'tags'], queryFn: () => listTagsFn() })
