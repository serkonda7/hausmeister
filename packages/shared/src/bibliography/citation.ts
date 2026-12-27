// How a work is written out where it is cited. No ArkType here: client and server use it.
export const ENTRY_TITLE_MAX = 500
export const ENTRY_SUBTITLE_MAX = 500
export const ENTRY_AUTHOR_MAX = 300
export const ENTRY_PUBLISHER_MAX = 300
export const ENTRY_YEAR_MAX = 60

export type CitedWork = {
	title: string
	subtitle: string | null
	author: string | null
	publisher: string | null
	year: string | null
}

/** Joins the parts with full stops, except after one that already ends in punctuation. */
const sentences = (parts: readonly (string | null | undefined)[]): string =>
	parts
		.filter((p): p is string => !!p)
		.map((p, i, all) => (i === all.length - 1 || /[.!?…]$/.test(p) ? p : `${p}.`))
		.join(' ')

/** "Roth, Karl: Ortschronik. Von den Anfängen bis 1945. Selbstverlag, 1987. S. 12", leaving out what is missing. */
export function citationText(work: CitedWork, pages?: string | null): string {
	return sentences([
		work.author ? `${work.author}: ${work.title}` : work.title,
		work.subtitle,
		[work.publisher, work.year].filter(Boolean).join(', '),
		pages,
	])
}
