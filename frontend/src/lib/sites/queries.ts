// TanStack Query options for historic sites, and the invalidation after writes.

import { type QueryClient, queryOptions, useQuery } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

/** All visible sites (map pins and list). */
export const sitesQuery = () =>
	queryOptions({ queryKey: ['sites', 'list'], queryFn: () => rpc.sites.list() })

/** The server's search, which looks in more than the list holds. */
export const siteSearchQuery = (q: string) =>
	queryOptions({
		queryKey: ['sites', 'search', q],
		queryFn: async () => ({ q, ids: new Set(await rpc.sites.search({ q })) }),
	})

/**
 * The server's matches for `q` ('' asks nothing). Never suspends, and never
 * answers with the matches of another `q`; a failed search just has none, and says so in `failed`.
 */
export function createSiteSearch(q: () => string) {
	const query = useQuery(() => ({ ...siteSearchQuery(q()), enabled: !!q() }))
	const answer = steadyData(query)
	const found = () => {
		const a = answer()
		return a?.q === q() ? a.ids : undefined
	}
	return {
		found,
		pending: () => !!q() && !found() && !query.isError,
		failed: () => !!q() && !found() && query.isError,
	}
}

export const siteQuery = (siteId: string) =>
	queryOptions({
		queryKey: ['sites', 'detail', siteId],
		queryFn: () => rpc.sites.get({ siteId }),
	})

/** Article history, newest first (needs `edit`). */
export const siteRevisionsQuery = (siteId: string) =>
	queryOptions({
		queryKey: ['sites', 'revisions', siteId],
		queryFn: () => rpc.sites.revisions({ siteId }),
	})

/** The sites linked to an inventory item. */
export const itemSitesQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['sites', 'for-item', itemId],
		queryFn: () => rpc.sites.forItem({ itemId }),
	})

/** After writing a site, its photos, sources or links, or the bibliography. */
export const invalidateSites = (qc: QueryClient) => qc.invalidateQueries({ queryKey: ['sites'] })

/** Drop a deleted site's cached answers, so nothing refetches them into a 404. */
export function forgetSite(qc: QueryClient, siteId: string) {
	qc.removeQueries({ queryKey: ['sites', 'detail', siteId] })
	qc.removeQueries({ queryKey: ['sites', 'revisions', siteId] })
}
