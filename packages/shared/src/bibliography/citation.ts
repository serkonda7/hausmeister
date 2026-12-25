// How a work is written out where it is cited. No ArkType here: client and server use it.
export type CitedWork = {
	title: string
	author: string | null
	publisher: string | null
	year: string | null
}

/** "Roth, Karl: Ortschronik. Selbstverlag, 1987. S. 12", leaving out what is missing. */
export function citationText(work: CitedWork, pages?: string | null): string {
	const parts = [
		work.author ? `${work.author}: ${work.title}` : work.title,
		[work.publisher, work.year].filter(Boolean).join(', '),
		pages,
	].filter((p): p is string => !!p)
	return parts
		.map((p, i) => (i === parts.length - 1 || /[.!?…]$/.test(p) ? p : `${p}.`))
		.join(' ')
}
