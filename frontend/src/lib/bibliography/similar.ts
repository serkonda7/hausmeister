// Finds entries that may already be the work someone is writing down.
import { citationText, type CitedWork } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { normalizeSearchText } from 'shared/src/normalize'

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue' }

/** Case, punctuation and the spelling of umlauts do not count: "Müller" is "MUELLER". */
const comparable = (text: string | null) =>
	normalizeSearchText(
		(text ?? '')
			.normalize('NFC')
			.toLowerCase()
			.replace(/[äöü]/g, (c) => UMLAUTS[c]!)
			.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' '),
	)

/** The same page with or without https, www, a slash at the end, a text anchor or tracking. */
function comparableUrl(raw: string | null): string | undefined {
	const url = raw ? URL.parse(raw) : null
	if (!url) return
	for (const key of [...url.searchParams.keys()])
		if (/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key)
	url.searchParams.sort()
	// Some web apps keep the address of the page behind the #.
	const page = /^#!?\//.test(url.hash) ? url.hash : ''
	return url.host.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '') + url.search + page
}

/** Both say something, and they have nothing in common. */
const differ = (a: readonly string[], b: readonly string[]) =>
	!!a.length && !!b.length && !a.some((x) => b.includes(x))

const nameWords = (author: string | null) =>
	comparable(author)
		.split(' ')
		.filter((w) => w.length > 1)
const years = (year: string | null): string[] => year?.match(/\d{4}/g) ?? []

/** Other volumes, editions and authors' works of the same title are different works. */
function isSameWork(a: CitedWork, b: CitedWork): boolean {
	const title = comparable(a.title)
	if (!title) return false
	// A pasted citation, as sources from before the bibliography have it.
	if (title === comparable(citationText(b))) return true
	const full = (w: CitedWork) => comparable(`${w.title} ${w.subtitle ?? ''}`)
	const sameTitle =
		full(a) === full(b) || (title === comparable(b.title) && !(a.subtitle && b.subtitle))
	return (
		sameTitle &&
		!differ(nameWords(a.author), nameWords(b.author)) &&
		!differ(years(a.year), years(b.year))
	)
}

/** The field that gives the entry away. */
export type SimilarBy = 'title' | 'url' | 'item'

export function findSimilar(
	draft: CitedWork & { id?: string; url: string | null; itemId?: string },
	entries: readonly EntryRow[],
): { entry: EntryRow; by: SimilarBy }[] {
	const url = comparableUrl(draft.url)
	const reason = (entry: EntryRow): SimilarBy | undefined => {
		if (entry.id === draft.id) return
		if (isSameWork(draft, entry)) return 'title'
		if (url && url === comparableUrl(entry.url)) return 'url'
		if (draft.itemId && draft.itemId === entry.item?.id) return 'item'
	}
	return entries.flatMap((entry) => {
		const by = reason(entry)
		return by ? [{ entry, by }] : []
	})
}
