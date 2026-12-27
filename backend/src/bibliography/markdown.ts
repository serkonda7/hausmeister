// A page's recognized text and figures as Markdown, and the whole document as one file.
import { citationText, type CitedWork } from 'shared/src/bibliography/citation'
import { m } from 'shared/src/paraglide/messages'
import type { Box, Layout, Line } from './layout'

export type PlacedFigure = { name: string; box: Box }

/** Lines inside a picture count as text from this mean confidence on: lettering, not hatching. */
const LETTERING = 75

/** "Kinder- und Jugendheim": a hyphen before one of these words belongs there. */
const KEEPS_HYPHEN = /^(?:und|oder|bis|bzw|sowie|u)(?![\p{L}\p{N}])/u
const SPLIT_WORD = /\p{L}[-⸗¬]$/u

/**
 * Keeps the lines of a paragraph as they are in the scan, to compare the two. Only a word
 * split at the line end is put back together, on the line it starts on.
 */
function joinLines(lines: readonly string[]): string {
	let text = ''
	for (const line of lines) {
		if (!text) text = line
		else if (SPLIT_WORD.test(text) && /^\p{L}/u.test(line) && !KEEPS_HYPHEN.test(line)) {
			const [word = '', ...rest] = line.split(' ')
			text = (/^\p{Ll}/u.test(word) ? text.slice(0, -1) : text) + word
			if (rest.length) text += `\n${rest.join(' ')}`
		} else text += `\n${line}`
	}
	return text
}

/** Also what would start a list, a heading or a code block at the start of a line, like "1848. ". */
const escape = (text: string) =>
	text
		.replace(/[\\*_[\]<`]/g, '\\$&')
		.replace(/^[#>+=~-]/gm, '\\$&')
		.replace(/^(\d+)([.)])(?=\s|$)/gm, '$1\\$2')

const confidence = ({ words }: Line) =>
	words.reduce((sum, w) => sum + w.confidence, 0) / words.length

function isInside(line: Box, figure: Box): boolean {
	const x = (line.left + line.right) / 2
	const y = (line.top + line.bottom) / 2
	return x > figure.left && x < figure.right && y > figure.top && y < figure.bottom
}

/** Paragraphs in reading order; each figure follows the last one that starts above it in its column. */
export function pageMarkdown(layout: Layout, figures: readonly PlacedFigure[]): string {
	const blocks: { box: Box; lines: string[] }[] = []
	for (const p of layout.paragraphs) {
		const lines = p.lines
			.filter((l) => l.words.length)
			.filter((l) => confidence(l) >= LETTERING || !figures.some((f) => isInside(l, f.box)))
			// Fraktur's long s, so that a search for "Darmstadt" finds "Darmſtadt".
			.map((l) =>
				l.words
					.map((w) => w.text)
					.join(' ')
					.replaceAll('ſ', 's'),
			)
		if (!lines.length) continue
		const last = blocks.at(-1)
		// A paragraph never ends inside a word: tesseract saw a gap that isn't one.
		if (last && SPLIT_WORD.test(last.lines.at(-1)!) && /^\p{Ll}/u.test(lines[0]!))
			last.lines.push(...lines)
		else blocks.push({ box: p, lines })
	}
	const after = new Map<number, string[]>()
	for (const { name, box } of figures) {
		const at = blocks.reduce(
			(found, b, i) =>
				b.box.top < box.top && b.box.left < box.right && b.box.right > box.left ? i : found,
			-1,
		)
		after.set(at, [...(after.get(at) ?? []), `![](${name})`])
	}
	return [
		...(after.get(-1) ?? []),
		...blocks.flatMap((b, i) => [escape(joinLines(b.lines)), ...(after.get(i) ?? [])]),
	].join('\n\n')
}

/** `![…](name)`: the files a page's text refers to. */
export const referencedFiles = (markdown: string): Set<string> =>
	new Set(Array.from(markdown.matchAll(/!\[[^\]\n]*\]\(([\w.-]+)\)/g), (match) => match[1]!))

export const documentMarkdown = (
	entry: CitedWork,
	pages: readonly { number: number; markdown: string }[],
): string =>
	[
		`# ${escape(citationText(entry))}`,
		...pages.flatMap((p) => [`## ${m.bib_doc_page({ number: p.number })}`, p.markdown]),
	]
		.filter(Boolean)
		.join('\n\n') + '\n'
