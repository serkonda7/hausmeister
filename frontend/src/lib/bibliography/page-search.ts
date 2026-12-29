// The server's search in the text of the scanned pages.
import { queryOptions, useQuery } from '@tanstack/solid-query'
import { searchTerms } from 'shared/src/bibliography/words'
import { SEARCH_MIN_FTS } from 'shared/src/items/constants'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

/** Below the sites' key: writes to sites and entries change what can be found. */
const pageSearchQuery = (q: string, entryId?: string) =>
	queryOptions({
		queryKey: ['sites', 'page-search', q, entryId ?? null],
		queryFn: async () => ({
			q,
			entryId,
			hits: await rpc.bibliography.searchPages({ q, entryId }),
		}),
	})

/** The index holds pieces of three characters: without a word that long there is nothing to look up. */
export const isPageSearch = (q: string) =>
	searchTerms(q).some((term) => [...term].length >= SEARCH_MIN_FTS)

/** Never suspends, and never answers with the hits of another `q`. With `entryId` all pages of one document. */
export function createPageSearch(q: () => string, entryId?: () => string | undefined) {
	// Without its document the key is that of the search in all of them, whose answer may be cached.
	const wanted = () => isPageSearch(q()) && (!entryId || !!entryId())
	const query = useQuery(() => ({
		...pageSearchQuery(q(), entryId?.()),
		enabled: wanted(),
	}))
	const answer = steadyData(query)
	const hits = () => {
		const a = answer()
		return wanted() && a?.q === q() && a.entryId === entryId?.() ? a.hits : undefined
	}
	return {
		hits,
		pending: () => wanted() && !hits() && !query.isError,
		error: () => (query.isError ? query.error : undefined),
	}
}
