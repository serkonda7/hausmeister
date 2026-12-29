// TanStack Query options for the bibliography. Its key is below the sites', since
// both show each other: `invalidateSites` covers it after every write.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

/** An entry with its scanned copy. Asks again while pages are waiting or being read, less often the longer it gets. */
export const documentQuery = (entryId: string) =>
	queryOptions({
		queryKey: ['sites', 'document', entryId],
		queryFn: () => rpc.bibliography.document({ id: entryId }),
		// Keeps the pages that did not change: a new object would close the page's open editor.
		reconcile: 'id',
		refetchInterval: ({ state }) => {
			const document = state.data?.document
			const pending = document?.status === 'waiting' || document?.status === 'running'
			return pending && Math.max(4000, document.pagesDone * 100)
		},
	})

/** All entries the user can see, by author and title. */
export const bibliographyQuery = () =>
	queryOptions({
		queryKey: ['sites', 'bibliography'],
		queryFn: () => rpc.bibliography.list(),
	})

/** Where the words are on a scanned page. A page's version changes with its text. */
export const pageWordsQuery = (pageId: string, version: number) =>
	queryOptions({
		// Not below 'sites': every write would load the words of every page on screen again.
		queryKey: ['page-words', pageId, version],
		queryFn: () => rpc.bibliography.pageWords({ id: pageId }),
		staleTime: Infinity,
		gcTime: 5 * 60_000,
	})
