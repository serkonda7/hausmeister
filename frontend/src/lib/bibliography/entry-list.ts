// How the bibliography page orders its entries.
import type { DataTableSort } from '@serkonda7/solid-components'
import type { DocumentStatus } from 'shared/src/bibliography/document'
import type { EntryRow } from 'shared/src/bibliography/types'

export const DEFAULT_ENTRY_SORT: DataTableSort = { key: 'title', direction: 'asc' }

/** Its scanned copy waits for someone: unchecked, or the text recognition stopped. */
export const isEntryToCheck = (e: EntryRow) =>
	e.document?.status === 'ready' || e.document?.status === 'failed'

/** Most urgent first. */
const DOCUMENT_ORDER: Record<DocumentStatus, number> = {
	failed: 0,
	ready: 1,
	running: 2,
	waiting: 3,
	reviewed: 4,
}

/** Years are free text ("um 1900", "14.05.1971"): the first four digits in a row count. */
function yearOf(e: EntryRow): number | undefined {
	const digits = e.year?.match(/\d{4}/)?.[0]
	return digits ? Number(digits) : undefined
}

function sortValue(e: EntryRow, key: string): string | number | undefined {
	switch (key) {
		case 'author':
			return e.author ?? undefined
		case 'year':
			return yearOf(e)
		case 'document':
			return e.document ? DOCUMENT_ORDER[e.document.status] : undefined
		case 'sites':
			return e.sites.length
		default:
			return e.title
	}
}

const collator = new Intl.Collator('de', { numeric: true })
const compare = (a: string | number, b: string | number) =>
	typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b))

/** Entries without a value come last in both directions, equal ones by title, then subtitle. */
export function sortEntries(entries: readonly EntryRow[], sort: DataTableSort): EntryRow[] {
	const sign = sort.direction === 'asc' ? 1 : -1
	return entries
		.map((entry) => ({ entry, value: sortValue(entry, sort.key) }))
		.sort((a, b) => {
			const byValue =
				a.value === undefined || b.value === undefined
					? Number(a.value === undefined) - Number(b.value === undefined)
					: sign * compare(a.value, b.value)
			return (
				byValue ||
				collator.compare(a.entry.title, b.entry.title) ||
				collator.compare(a.entry.subtitle ?? '', b.entry.subtitle ?? '')
			)
		})
		.map(({ entry }) => entry)
}
