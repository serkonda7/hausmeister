// Lays the current text of a page over the places of its first reading. The reading is
// never changed, so this is worked out anew from the two whenever a page is shown.
import {
	joinSplitWord,
	type PageLine,
	type PlacedAt,
	type PlacedLine,
	type PlacedWord,
} from 'shared/src/bibliography/words'
import { plainText } from './markdown'

/** A word of the text, with its place, or several when it is split at the end of lines. */
type Token = { text: string; places: { word: PlacedWord; line: number }[] }

/** With more to compare (old times new words), words that occur only once divide the text first. */
const MAX_COMPARED = 4_000_000
/** As many words as before, and this few, replace each other one by one. */
const MAX_PAIRS = 4
/** More new words in one place than this say nothing about where they stand. */
const MAX_INSERTED = 12

/** `current`: the words of the text. It keeps apart what only looks split, like "Baden-" before a new paragraph. */
function tokensOf(lines: readonly PlacedLine[], current: ReadonlySet<string>): Token[] {
	const tokens: Token[] = []
	for (const [line, words] of lines.entries())
		for (const [i, word] of words.entries()) {
			const last = tokens.at(-1)
			const joined = !i && last && joinSplitWord(last.text, word.text)
			const apart = last && current.has(last.text) && current.has(word.text)
			if (last && joined && (!apart || current.has(joined))) {
				last.text = joined
				last.places.push({ word, line })
			} else tokens.push({ text: word.text, places: [{ word, line }] })
		}
	return tokens
}

/** Pairs of words that occur once in each, in the same order in both. */
function anchors(a: readonly string[], b: readonly string[]): [number, number][] {
	const once = (words: readonly string[]) => {
		const at = new Map<string, number>()
		for (const [i, word] of words.entries()) at.set(word, at.has(word) ? -1 : i)
		return at
	}
	const inA = once(a)
	const inB = once(b)
	// The longest run that ascends in b: ends[n] is the lowest last pair of one with n + 1 pairs.
	type Pair = { i: number; j: number; before: Pair | undefined }
	const ends: Pair[] = []
	for (const [i, word] of a.entries()) {
		const j = inB.get(word) ?? -1
		if (j < 0 || inA.get(word) !== i) continue
		let low = 0
		let high = ends.length
		while (low < high) {
			const middle = (low + high) >> 1
			if (ends[middle]!.j < j) low = middle + 1
			else high = middle
		}
		ends[low] = { i, j, before: ends[low - 1] }
	}
	const pairs: [number, number][] = []
	for (let pair = ends.at(-1); pair; pair = pair.before) pairs.push([pair.i, pair.j])
	return pairs.reverse()
}

/** Pairs of equal words in both, in order and as many as possible. */
function commonWords(a: readonly string[], b: readonly string[]): [number, number][] {
	let start = 0
	while (start < a.length && start < b.length && a[start] === b[start]) start++
	let end = 0
	while (
		end < a.length - start &&
		end < b.length - start &&
		a[a.length - 1 - end] === b[b.length - 1 - end]
	)
		end++
	const pairs: [number, number][] = Array.from({ length: start }, (_, i) => [i, i])
	const [rows, columns] = [a.length - start - end, b.length - start - end]
	if (rows * columns <= MAX_COMPARED) {
		// longest[i][j]: common words from i and j to the end.
		const stride = columns + 1
		const longest = new Uint16Array((rows + 1) * stride)
		for (let i = rows - 1; i >= 0; i--)
			for (let j = columns - 1; j >= 0; j--)
				longest[i * stride + j] =
					a[start + i] === b[start + j]
						? longest[(i + 1) * stride + j + 1]! + 1
						: Math.max(longest[(i + 1) * stride + j]!, longest[i * stride + j + 1]!)
		for (let i = 0, j = 0; i < rows && j < columns;) {
			if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++])
			else if (longest[(i + 1) * stride + j]! >= longest[i * stride + j + 1]!) i++
			else j++
		}
	} else {
		const [middleA, middleB] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
		const fixed = anchors(middleA, middleB)
		let [i, j] = [0, 0]
		for (const [nextI, nextJ] of fixed.length ? [...fixed, [rows, columns] as const] : []) {
			for (const [x, y] of commonWords(middleA.slice(i, nextI), middleB.slice(j, nextJ)))
				pairs.push([start + i + x, start + j + y])
			if (nextI < rows) pairs.push([start + nextI, start + nextJ])
			i = nextI + 1
			j = nextJ + 1
		}
	}
	for (let i = end; i > 0; i--) pairs.push([a.length - i, b.length - i])
	return pairs
}

/** Writes one word over the place of another, on both lines if that one was split. */
function replaceWord(token: Token, text: string) {
	const [first, second, third] = token.places
	if (!first) return
	if (third) return spreadWords([token], [text])
	if (second) {
		const cut = Math.min(first.word.text.length - 1, text.length - 1)
		const [before, after] = [`${text.slice(0, cut)}-`, text.slice(cut)]
		const fits = cut > 0 && joinSplitWord(before, after) === text
		first.word.text = fits ? before : text
		second.word.text = fits ? after : ''
	} else first.word.text = text
}

/** Spreads the new words over the places of the old ones, by their length. */
function spreadWords(old: readonly Token[], words: readonly string[]) {
	const places = old.flatMap((t) => t.places)
	const at: PlacedAt = new Set(places.map((p) => p.line)).size > 2 ? 'page' : 'line'
	const width = places.reduce((sum, p) => sum + p.word.width, 0) || 1
	const length = words.reduce((sum, w) => sum + w.length, 0)
	for (const { word } of places) Object.assign(word, { text: '', at })
	let [i, passed, written] = [0, 0, 0]
	for (const text of words) {
		const middle = ((written + text.length / 2) / length) * width
		while (i < places.length - 1 && passed + places[i]!.word.width < middle)
			passed += places[i++]!.word.width
		const { word } = places[i]!
		word.text += word.text ? ` ${text}` : text
		written += text.length
	}
}

export function placeWords(reading: readonly PageLine[], markdown: string): PlacedLine[] {
	const lines = reading.map((line) =>
		line.map(([x, y, width, height, text]): PlacedWord => {
			return { x, y, width, height, text, at: 'word' }
		}),
	)
	const words = plainText(markdown).split(/\s+/).filter(Boolean)
	const tokens = tokensOf(lines, new Set(words))
	if (!tokens.length) return []
	const inserted: { after: PlacedWord | undefined; line: number; word: PlacedWord }[] = []
	let [i, j] = [0, 0]
	for (const [nextI, nextJ] of [
		...commonWords(
			tokens.map((t) => t.text),
			words,
		),
		[tokens.length, words.length] as const,
	]) {
		const old = tokens.slice(i, nextI)
		const current = words.slice(j, nextJ)
		if (old.length === current.length && old.length <= MAX_PAIRS)
			for (const [n, token] of old.entries()) replaceWord(token, current[n]!)
		else if (old.length) spreadWords(old, current)
		else if (current.length) {
			// New words stand between two old ones: right behind the one before.
			const before = tokens[i - 1]?.places.at(-1)
			const next = before ?? tokens[0]!.places[0]!
			inserted.push({
				after: before?.word,
				line: next.line,
				word: {
					...next.word,
					x: before ? next.word.x + next.word.width : next.word.x,
					width: 0,
					text: current.join(' '),
					at: current.length > MAX_INSERTED ? 'page' : 'line',
				},
			})
		}
		i = nextI + 1
		j = nextJ + 1
	}
	for (const { after, line, word } of inserted)
		lines[line]!.splice(after ? lines[line]!.indexOf(after) + 1 : 0, 0, word)
	return lines
}
