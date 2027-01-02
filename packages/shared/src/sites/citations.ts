// Citations [^n] in a site's article and usage history.

const CITATION = /\[\^(\d{1,6})\]/g

export const citedNumbers = (text: string): number[] =>
	Array.from(text.matchAll(CITATION), (m) => Number(m[1]))

/** Replaces the numbers that have an entry in `numbers`, all at once. */
export const renumberCitations = (text: string, numbers: ReadonlyMap<number, number>): string =>
	text.replace(CITATION, (all, n: string) => {
		const number = numbers.get(Number(n))
		return number === undefined ? all : `[^${number}]`
	})
