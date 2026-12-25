import { type Accessor, createEffect, createSignal, untrack } from 'solid-js'

/**
 * The data of a query its route already loaded, read outside Suspense. A plain
 * `q.data` suspends once on the first refetch, which takes the page out of the
 * document for a moment: an open `<dialog>` is then no longer modal.
 */
export function steadyData<T>(query: { readonly data: T | undefined }): Accessor<T | undefined> {
	const [data, setData] = createSignal(untrack(() => query.data))
	// Effects never suspend.
	createEffect(() => {
		const next = query.data
		setData(() => next)
	})
	return data
}
