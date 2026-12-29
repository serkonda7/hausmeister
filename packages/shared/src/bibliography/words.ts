// The words of a scanned page and where they are on it: for the invisible text over
// the scan, and for marking what a search found. No ArkType here: client and server use it.
import { normalizeSearchText } from '../normalize'

/**
 * One word: left, top, width and height as parts of the page, in units of 1/POSITION_UNITS,
 * and its text. Independent of the size of the picture.
 */
export type PageWord = [x: number, y: number, width: number, height: number, text: string]
/** A printed line, its words from left to right. Lines come in reading order. */
export type PageLine = PageWord[]
export const POSITION_UNITS = 10_000

/**
 * How well a word's place is known after someone corrected the text:
 *   word  exactly
 *   line  only roughly: mark its whole line
 *   page  not at all, it stands somewhere among the words it replaced: mark nothing
 */
export type PlacedAt = 'word' | 'line' | 'page'
/** `text` holds several words where a correction split one, and none where it removed one. */
export type PlacedWord = {
	x: number
	y: number
	width: number
	height: number
	text: string
	at: PlacedAt
}
/** The current text of a page, corrections included, on the places of the first reading. */
export type PlacedLine = PlacedWord[]

/** "Kinder- und Jugendheim": a hyphen before one of these words belongs there. */
const KEEPS_HYPHEN = /^(?:und|oder|bis|bzw|sowie|u)(?![\p{L}\p{N}])/u
const SPLIT_WORD = /\p{L}[-⸗¬]$/u

/**
 * Puts a word that is split at the end of a line back together: "Darm-" and "stadt" are
 * "Darmstadt", "Berlin-" and "Mitte" stay "Berlin-Mitte". Undefined when they are two words.
 */
export function joinSplitWord(before: string, after: string): string | undefined {
	if (!SPLIT_WORD.test(before) || !/^\p{L}/u.test(after) || KEEPS_HYPHEN.test(after)) return
	return (/^\p{Ll}/u.test(after) ? before.slice(0, -1) : before) + after
}

/** The words of a search as they are looked for: each anywhere, also inside a longer word. */
export const searchTerms = (q: string): string[] => [
	...new Set(normalizeSearchText(q).split(' ').filter(Boolean)),
]

/**
 * Where the terms occur in a text, as ranges of the text itself: ordered, without overlaps.
 * Compares like normalizeSearchText ("Straße" contains "strass").
 */
export function findTerms(
	text: string,
	terms: readonly string[],
): { start: number; end: number }[] {
	let folded = ''
	/** For every character of `folded`, where the character it came from starts and ends. */
	const from: number[] = []
	const to: number[] = []
	let i = 0
	for (const char of text) {
		const plain = /\s/.test(char) ? ' ' : normalizeSearchText(char)
		for (let n = 0; n < plain.length; n++) {
			from.push(i)
			to.push(i + char.length)
		}
		folded += plain
		i += char.length
	}
	const found: { start: number; end: number }[] = []
	for (const term of terms)
		for (let at = folded.indexOf(term); term && at >= 0; at = folded.indexOf(term, at + 1))
			found.push({ start: from[at]!, end: to[at + term.length - 1]! })
	found.sort((a, b) => a.start - b.start)
	const merged: typeof found = []
	for (const range of found) {
		const last = merged.at(-1)
		if (last && range.start < last.end) last.end = Math.max(last.end, range.end)
		else merged.push(range)
	}
	return merged
}

type Rect = Pick<PlacedWord, 'x' | 'y' | 'width' | 'height'>

export function surround(boxes: readonly Rect[]): Rect {
	const x = Math.min(...boxes.map((b) => b.x))
	const y = Math.min(...boxes.map((b) => b.y))
	return {
		x,
		y,
		width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
		height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
	}
}

/** The places to mark for a search: words, or whole lines where a correction moved the words. */
export function findMarks(lines: readonly PlacedLine[], terms: readonly string[]): Rect[] {
	if (!terms.length) return []
	let text = ''
	const words: { start: number; end: number; word: PlacedWord; line: PlacedLine }[] = []
	for (const line of lines)
		for (const word of line) {
			if (!word.text) continue
			const last = words.at(-1)
			const joined = last && last.line !== line && joinSplitWord(last.word.text, word.text)
			if (last && joined) {
				// Without the hyphen, unless it is part of the word.
				text = text.slice(0, last.start) + joined.slice(0, -word.text.length)
				last.end = text.length
			} else if (text) text += ' '
			words.push({ start: text.length, end: text.length + word.text.length, word, line })
			text += word.text
		}
	const marks = new Set<PlacedWord | PlacedLine>()
	for (const { start, end } of findTerms(text, terms))
		for (const w of words)
			if (w.start < end && w.end > start && w.word.at !== 'page')
				marks.add(w.word.at === 'word' ? w.word : w.line)
	return [...marks].map((m) => (Array.isArray(m) ? surround(m) : m))
}
