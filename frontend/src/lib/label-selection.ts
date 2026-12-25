// Which items the /labels page prints. The list normally lives in the URL; a long
// one would not survive a reload there (request header limit), so it goes into
// the history entry's state instead.

/** Above this many ids (about 9 kB of URL) they go into the history state. */
const URL_IDS_MAX = 200

declare module '@tanstack/solid-router' {
	interface HistoryState {
		labelItems?: string[]
	}
}

/** The `search.item` and `state` that carry these ids to /labels. */
export const labelItemsTarget = (ids: string[]) =>
	ids.length > URL_IDS_MAX ? { item: [], state: { labelItems: ids } } : { item: ids, state: {} }
