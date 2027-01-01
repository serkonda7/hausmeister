import { queryOptions } from '@tanstack/solid-query'
import { rpc, rpcGet } from '~/lib/rpc'

/** The signed-in user (or null). Invalidate after sign-in/out. Keep it cheap: navigations wait for it when stale. */
export const sessionQuery = () =>
	queryOptions({
		queryKey: ['session'],
		// GET: the first one is answered by index.html's preload.
		queryFn: () => rpcGet('auth', 'session'),
		staleTime: 60_000,
	})

/** The signed-in user's passkeys (account page). */
export const myPasskeysQuery = () =>
	queryOptions({
		queryKey: ['me', 'passkeys'],
		queryFn: () => rpc.auth.passkeys(),
	})

/** The signed-in user's access tokens for AI clients (account page); never the tokens themselves. */
export const myAccessTokensQuery = () =>
	queryOptions({
		queryKey: ['me', 'access-tokens'],
		queryFn: () => rpc.accessTokens.list(),
	})

export const googleEnabledQuery = () =>
	queryOptions({
		queryKey: ['google-enabled'],
		queryFn: () => rpcGet('auth', 'googleEnabled'),
		retry: false,
		staleTime: 60_000,
	})

export const loginMethodsQuery = () =>
	queryOptions({
		queryKey: ['me', 'login-methods'],
		queryFn: () => rpc.auth.loginMethods(),
	})
