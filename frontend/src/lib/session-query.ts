import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

/** The signed-in user (or null). Invalidate after sign-in/out. */
export const sessionQuery = () =>
	queryOptions({
		queryKey: ['session'],
		queryFn: () => rpc.auth.session(),
		staleTime: 60_000,
	})

/** Role and group names of the signed-in user. */
export const myProfileQuery = () =>
	queryOptions({
		queryKey: ['me', 'profile'],
		queryFn: () => rpc.auth.profile(),
	})

/** The signed-in user's passkeys (account page). */
export const myPasskeysQuery = () =>
	queryOptions({
		queryKey: ['me', 'passkeys'],
		queryFn: () => rpc.auth.passkeys(),
	})
