// TanStack Query options for historic sites, and the invalidation after writes.

import { type QueryClient, queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

/** All visible sites (map pins and list). */
export const sitesQuery = () =>
	queryOptions({ queryKey: ['sites', 'list'], queryFn: () => rpc.sites.list() })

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

/** After writing a site, its photos, sources, visits or links. */
export const invalidateSites = (qc: QueryClient) => qc.invalidateQueries({ queryKey: ['sites'] })

/** Drop a deleted site's cached answers, so nothing refetches them into a 404. */
export function forgetSite(qc: QueryClient, siteId: string) {
	qc.removeQueries({ queryKey: ['sites', 'detail', siteId] })
	qc.removeQueries({ queryKey: ['sites', 'revisions', siteId] })
}
