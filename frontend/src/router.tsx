// Must stay the first import: configures Zod before any schema is built.
import './lib/zod-config'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/solid-query'
import { createRouter } from '@tanstack/solid-router'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { routeTree } from './routeTree.gen'

export type RouterContext = {
	queryClient: QueryClient
	/** Starts loading the code of these matches (the root's beforeLoad calls it). */
	preloadRouteChunks: (matches: { routeId: string }[]) => void
}

export function createAppRouter() {
	// A 401 from any procedure means the session is gone (signed out elsewhere, disabled, password reset): go to /login.
	const onError = (err: unknown) => {
		if (isSignedOutError(err)) goToLogin()
	}
	const queryClient = new QueryClient({
		queryCache: new QueryCache({ onError }),
		mutationCache: new MutationCache({ onError }),
		defaultOptions: {
			queries: {
				staleTime: 30_000,
				retry: (count, err) => !isSignedOutError(err) && count < 1,
			},
		},
	})
	// Route chunks load only after every beforeLoad has finished; starting them from the root's beforeLoad overlaps the download with the session check.
	const preloadRouteChunks = (matches: { routeId: string }[]) => {
		for (const match of matches) {
			const route = router.routesById[match.routeId as keyof typeof router.routesById]
			// Errors surface (and are retried) when the router loads the chunk itself.
			if (route) router.loadRouteChunk(route)?.catch(() => {})
		}
	}
	const router = createRouter({
		routeTree,
		context: { queryClient, preloadRouteChunks } satisfies RouterContext,
		scrollRestoration: true,
		defaultPreload: 'intent',
		// Loaders should read through queryClient.ensureQueryData; Query owns caching.
		defaultPreloadStaleTime: 0,
		Wrap: (props) => (
			<QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
		),
	})
	return router
}

declare module '@tanstack/solid-router' {
	interface Register {
		router: ReturnType<typeof createAppRouter>
	}
}
