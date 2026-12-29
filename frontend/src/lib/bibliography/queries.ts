// TanStack Query options for the bibliography. Its key is below the sites', since
// both show each other: `invalidateSites` covers it after every write.
import { type QueryClient, queryOptions } from '@tanstack/solid-query'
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

/** Shows a page as checked or not without loading the text of all pages again. */
export async function showPageChecked(
	qc: QueryClient,
	entryId: string,
	pageId: string,
	checked: boolean,
) {
	const { queryKey } = documentQuery(entryId)
	// An answer already on its way may be older than the write.
	await qc.cancelQueries({ queryKey })
	qc.setQueryData(queryKey, (data) => {
		if (!data?.document) return data
		const pages = data.document.pages.map((p) => (p.id === pageId ? { ...p, checked } : p))
		const pagesChecked = pages.filter((p) => p.checked).length
		return { ...data, document: { ...data.document, pages, pagesChecked } }
	})
}

/** After checking a page: nothing else shows it. */
export const invalidateEntries = (qc: QueryClient) =>
	qc.invalidateQueries({ queryKey: bibliographyQuery().queryKey })

/** All entries the user can see, by author and title. */
export const bibliographyQuery = () =>
	queryOptions({
		queryKey: ['sites', 'bibliography'],
		queryFn: () => rpc.bibliography.list(),
	})
