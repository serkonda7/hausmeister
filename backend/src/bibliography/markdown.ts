// A page's recognized text and figures as Markdown, and the whole document as one file.
import { citationText, type CitedWork } from 'shared/src/bibliography/citation'
import { joinSplitWord, type PageLine, POSITION_UNITS } from 'shared/src/bibliography/words'
import { m } from 'shared/src/paraglide/messages'
import type { Box, Layout, Line, Paragraph } from './layout'

export type PlacedFigure = { name: string; box: Box }

/** Lines inside a picture count as text from this mean confidence on: lettering, not hatching. */
const LETTERING = 75

/**
 * Keeps the lines of a paragraph as they are in the scan, to compare the two. Only a word
 * split at the line end is put back together, on the line it starts on.
 */
function joinLines(lines: readonly string[]): string {
	let text = ''
	for (const line of lines) {
		const [word = '', ...rest] = line.split(' ')
		const joined = joinSplitWord(text, word)
		if (joined) text = [joined, rest.join(' ')].filter(Boolean).join('\n')
		else text += text ? `\n${line}` : line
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

/** What counts as the page's text: no letters seen in pictures. */
export const readableText = (layout: Layout, figures: readonly PlacedFigure[]): Paragraph[] =>
	layout.paragraphs
		.map((p) => ({
			...p,
			lines: p.lines
				.filter((l) => l.words.length)
				.filter(
					(l) => confidence(l) >= LETTERING || !figures.some((f) => isInside(l, f.box)),
				)
				.map((l) => ({
					...l,
					// Fraktur's long s, so that a search for "Darmstadt" finds "Darmſtadt".
					words: l.words.map((w) => ({ ...w, text: w.text.replaceAll('ſ', 's') })),
				})),
		}))
		.filter((p) => p.lines.length)

/** Where the words are, as parts of the page: it is stored in another size than it is read in. */
export function wordPositions(page: Box, paragraphs: readonly Paragraph[]): PageLine[] {
	const [width, height] = [page.right - page.left, page.bottom - page.top]
	const part = (pixels: number, of: number) => Math.round((pixels / of) * POSITION_UNITS)
	return paragraphs.flatMap((p) =>
		p.lines.map((l) =>
			l.words.map((w): PageLine[number] => [
				part(w.left - page.left, width),
				part(w.top - page.top, height),
				part(w.right - w.left, width),
				part(w.bottom - w.top, height),
				w.text,
			]),
		),
	)
}

/** Paragraphs in reading order; each figure follows the last one that starts above it in its column. */
export function pageMarkdown(
	paragraphs: readonly Paragraph[],
	figures: readonly PlacedFigure[],
): string {
	const blocks: { box: Box; lines: string[] }[] = []
	for (const p of paragraphs) {
		const lines = p.lines.map((l) => l.words.map((w) => w.text).join(' '))
		const last = blocks.at(-1)
		// A paragraph never ends inside a word: tesseract saw a gap that isn't one.
		if (last && /^\p{Ll}/u.test(lines[0]!) && joinSplitWord(last.lines.at(-1)!, lines[0]!))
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

/** The text of a page without the Markdown around it: what is searched and laid over the scan. */
export const plainText = (markdown: string): string =>
	markdown
		.replace(/^!\[[^\]\n]*\]\([\w.-]+\)\s*$/gm, '')
		.replace(/^(?:#{2,3}\s+|\s{0,3}>\s?|\s{0,3}[-*]\s+)/gm, '')
		.replace(/\[((?:\\.|[^\]\\\n])+)\]\(https?:\/\/[^\s)]+\)/gi, '$1')
		.replace(/\\([\\*_[\]#><`+=~.)-])|\*{1,2}|(?<![\p{L}\p{N}_])_|_(?![\p{L}\p{N}_])/gu, '$1')
		.replace(/\n{3,}/g, '\n\n')
		.trim()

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
