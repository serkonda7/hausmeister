import { createRootRouteWithContext, HeadContent, Outlet } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Toaster } from '~/components/ui/toast'
import { sessionQuery } from '~/lib/session-query'
import type { RouterContext } from '~/router'

export const Route = createRootRouteWithContext<RouterContext>()({
	// Every route can read `context.user` (SessionUser | null).
	beforeLoad: async ({ context, matches }) => {
		// Navigations check a stale session first; fetch the matched routes' code meanwhile instead of after it.
		context.preloadRouteChunks(matches)
		return { user: await context.queryClient.fetchQuery(sessionQuery()) }
	},
	head: () => ({ meta: [{ title: m.app_name() }] }),
	notFoundComponent: () => (
		<main class="error-page">
			<p>{m.error_not_found()}</p>
			<a href="/" class="link-underlined">
				{m.error_back_home()}
			</a>
		</main>
	),
	component: Root,
})

function Root() {
	return (
		<>
			{/* Keeps document.title in step with the matched routes' `head`. */}
			<HeadContent />
			<Outlet />
			<Toaster />
		</>
	)
}
