// TanStack Query options for historic sites and trips, and the invalidation after writes.
// Site writes: invalidateSites. Trip writes: invalidateTrips (visits show up on both sides).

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

export const tripsQuery = () =>
	queryOptions({ queryKey: ['trips', 'list'], queryFn: () => rpc.trips.list() })

export const tripQuery = (id: string) =>
	queryOptions({ queryKey: ['trips', 'detail', id], queryFn: () => rpc.trips.get({ id }) })

/**
 * After writing a site, its photos, sources, visits or links. Also the trips:
 * they show stops, photos and counts of sites.
 */
export const invalidateSites = (qc: QueryClient) =>
	Promise.all([
		qc.invalidateQueries({ queryKey: ['sites'] }),
		qc.invalidateQueries({ queryKey: ['trips'] }),
	])

/** After writing a trip: sites show the trip's title on their visits. */
export const invalidateTrips = invalidateSites

/** Drop a deleted site's or trip's cached answers, so nothing refetches them into a 404. */
export function forgetSite(qc: QueryClient, siteId: string) {
	qc.removeQueries({ queryKey: ['sites', 'detail', siteId] })
	qc.removeQueries({ queryKey: ['sites', 'revisions', siteId] })
}
export const forgetTrip = (qc: QueryClient, id: string) =>
	qc.removeQueries({ queryKey: ['trips', 'detail', id] })
