// How the bibliography page filters and orders its entries.
import {
	type ComboboxOption,
	type DataTableSort,
	type FilterTableValue,
	type FilterTableValues,
	parseFilterTableRange,
} from '@serkonda7/solid-components'
import { citationText } from 'shared/src/bibliography/citation'
import { allPagesChecked, type DocumentStatus } from 'shared/src/bibliography/document'
import type { EntryRow } from 'shared/src/bibliography/types'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'

export const DEFAULT_ENTRY_SORT: DataTableSort = { key: 'title', direction: 'asc' }

/** As the table shows it: with all pages checked it counts as reviewed, even while the PDF is kept. */
const shownStatus = ({ document: d }: EntryRow): DocumentStatus | undefined =>
	d?.status === 'ready' && allPagesChecked(d) ? 'reviewed' : d?.status

/** Its scanned copy waits for someone: pages are unchecked, or the text recognition stopped. */
const isEntryToCheck = (e: EntryRow) => {
	const status = shownStatus(e)
	return status === 'ready' || status === 'failed'
}

/** The caller can go on with its scanned copy: start the text recognition again, check pages or finish the review. */
export const needsReview = ({ document: d }: EntryRow) =>
	!!d?.canEdit && (d.status === 'failed' || d.status === 'ready')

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
		case 'document': {
			const status = shownStatus(e)
			return status && DOCUMENT_ORDER[status]
		}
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

/** Choice of the author and site filters for entries that have none. */
const NONE = '__none__'

/** Several authors are separated by semicolons: "Roth, Karl; Lindner, Eva". */
export const authorsOf = (author: string | null) =>
	(author ?? '')
		.split(';')
		.map((name) => name.trim())
		.filter(Boolean)

export function authorOptions(entries: readonly EntryRow[]): ComboboxOption[] {
	const names = [...new Set(entries.flatMap((e) => authorsOf(e.author)))].sort(collator.compare)
	return [
		{ value: NONE, label: m.bib_filter_no_author() },
		...names.map((name) => ({ value: name, label: name })),
	]
}

/** The cited sites by id, as two may have the same name. */
export function siteOptions(entries: readonly EntryRow[]): ComboboxOption[] {
	const names = new Map(entries.flatMap((e) => e.sites.map((s) => [s.id, s.name] as const)))
	return [
		{ value: NONE, label: m.bib_uncited() },
		...[...names]
			.map(([value, label]) => ({ value, label }))
			.sort((a, b) => collator.compare(a.label, b.label)),
	]
}

/** Any of the picked values is enough. */
const matchesAny = (own: readonly string[], picked: FilterTableValue) =>
	own.length ? own.some((value) => picked.includes(value)) : picked.includes(NONE)

function matchesFilter(e: EntryRow, key: string, value: FilterTableValue): boolean {
	switch (key) {
		case 'author':
			return matchesAny(authorsOf(e.author), value)
		case 'sites':
			return matchesAny(
				e.sites.map((s) => s.id),
				value,
			)
		case 'year': {
			const year = yearOf(e)
			const { min, max } = parseFilterTableRange(String(value))
			return (
				year !== undefined && (!min || year >= Number(min)) && (!max || year <= Number(max))
			)
		}
		case 'document':
			return !!e.document === (value === 'true')
		case 'check':
			return isEntryToCheck(e) === (value === 'true')
		default:
			return true
	}
}

/** `values` are those of the page's FilterTable, with the quick search under `q`. */
export function filterEntries(
	entries: readonly EntryRow[],
	{ q, ...filters }: FilterTableValues,
): EntryRow[] {
	const active = Object.entries(filters)
	const words = normalizeSearchText(String(q ?? ''))
		.split(' ')
		.filter(Boolean)
	return entries.filter((e) => {
		if (!active.every(([key, value]) => matchesFilter(e, key, value))) return false
		if (!words.length) return true
		const haystack = normalizeSearchText(
			[citationText(e), e.url, e.item?.name, ...e.sites.map((s) => s.name)].join(' '),
		)
		return words.every((w) => haystack.includes(w))
	})
}
