const plain = (s: string) => s.replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '')

/**
 * Lowercase and diacritic-free like normalizeSearchText, but with the whitespace as it is:
 * enough for a long text that is searched for single words. Only what is not ASCII needs
 * more than lowercase, and a text repeats the same few letters.
 */
export function foldSearchText(s: string): string {
	const known = new Map<string, string>()
	return s.toLowerCase().replace(/[^\0-\x7f]+/g, (run) => {
		let folded = known.get(run)
		if (folded === undefined) known.set(run, (folded = plain(run)))
		return folded
	})
}

/**
 * Produces a lowercase, diacritic-free, whitespace-normalized form suitable
 * for searching. Note that "ä" becomes "a" (not "ae") and "ß" becomes "ss".
 */
export function normalizeSearchText(s: string): string {
	return foldSearchText(s).replace(/\s+/g, ' ').trim()
}
