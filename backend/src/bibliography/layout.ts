// What is where on a scanned page: tesseract's hOCR answer as paragraphs and
// picture areas, and the figures (engravings, photos, drawings) cut out of the scan.
//
// Tesseract marks picture areas only roughly: they reach into the margin, take
// in the shadow of the binding, and cover whole pages of plain text. So its areas
// say where to look, and the pixels decide: what is dark there, is no recognized
// text and no thin line, and does not run off the page.

export type Box = { left: number; top: number; right: number; bottom: number }
export type Word = Box & { text: string; confidence: number }
export type Line = Box & { words: Word[] }
export type Paragraph = Box & { lines: Line[] }
export type Layout = Box & { paragraphs: Paragraph[]; pictures: Box[] }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
const unescape = (s: string) =>
	s.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ENTITIES[e]!)

const ELEMENT =
	/<(?:div|p|span) class='(ocr_page|ocr_photo|ocr_par|ocr_line|ocr_caption|ocr_header|ocr_textfloat|ocrx_word)'[^>]*?title=(?:"([^"]*)"|'([^']*)')[^>]*>(?:([^<]*(?:<(?:strong|em)>[^<]*<\/(?:strong|em)>)?)<\/span>)?/g

/** Reads tesseract's hOCR. Only its fixed output is understood, not any HTML. */
export function parseHocr(hocr: string): Layout {
	const layout: Layout = { left: 0, top: 0, right: 0, bottom: 0, paragraphs: [], pictures: [] }
	for (const [, kind, double, single, content] of hocr.matchAll(ELEMENT)) {
		const title = double ?? single ?? ''
		const b = /bbox (\d+) (\d+) (\d+) (\d+)/.exec(title)
		if (!b) continue
		const box = { left: +b[1]!, top: +b[2]!, right: +b[3]!, bottom: +b[4]! }
		if (kind === 'ocr_page') Object.assign(layout, box)
		else if (kind === 'ocr_photo') layout.pictures.push(box)
		else if (kind === 'ocr_par') layout.paragraphs.push({ ...box, lines: [] })
		else if (kind !== 'ocrx_word') layout.paragraphs.at(-1)?.lines.push({ ...box, words: [] })
		else {
			const text = unescape(content ?? '').trim()
			const confidence = Number(/x_wconf (\d+)/.exec(title)?.[1] ?? 0)
			if (text)
				layout.paragraphs
					.at(-1)
					?.lines.at(-1)
					?.words.push({ ...box, text, confidence })
		}
	}
	return layout
}

/** Edge of a cell of the coarse map, in pixels of the scan: under a millimetre at 300 dpi. */
export const CELL = 8
/** A word tesseract is surer of than this is text; in pictures it sees words it doubts. */
const SURE = 50
/** Smallest figure, as parts of the page: its shorter side, and its area. */
const MIN_SIDE = 0.06
const MIN_AREA = 0.008
/** How much of its box a patch fills at least: the printed frame around a page fills little. */
const MIN_FILL = 0.2
/** With more of its area under recognized words it is text after all. */
const MAX_TEXT = 0.2

/** A greyscale picture of the page with one byte per cell. */
export type Cells = { data: Uint8Array; width: number; height: number }

const intersects = (a: Box, b: Box) =>
	a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
const union = (a: Box, b: Box): Box => ({
	left: Math.min(a.left, b.left),
	top: Math.min(a.top, b.top),
	right: Math.max(a.right, b.right),
	bottom: Math.max(a.bottom, b.bottom),
})
const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top)

/** Boxes that touch become one, until none do. */
function mergeTouching(boxes: readonly Box[]): Box[] {
	const out: Box[] = []
	for (let box of boxes) {
		for (let i = 0; i < out.length;) {
			if (intersects(out[i]!, box)) {
				box = union(box, out[i]!)
				out.splice(i, 1)
				i = 0
			} else i++
		}
		out.push(box)
	}
	return out
}

/** The highest or lowest value within `r` cells in both directions. */
function spread({ data, width, height }: Cells, r: number, highest: boolean): Uint8Array {
	let from = data
	for (const [step, max] of [
		[1, width - 1],
		[width, height - 1],
	] as const) {
		// Comparing with one neighbour on each side, ever further away, covers all in between.
		for (let reach = 0; reach < r;) {
			const by = Math.min(2 * reach + 1, r - reach)
			const to = new Uint8Array(from.length)
			for (let i = 0; i < from.length; i++) {
				const at = step === 1 ? i % width : Math.floor(i / width)
				const a = from[i - Math.min(by, at) * step]!
				const b = from[i + Math.min(by, max - at) * step]!
				const v = from[i]!
				to[i] = highest ? Math.max(v, a, b) : Math.min(v, a, b)
			}
			from = to
			reach += by
		}
	}
	return from
}

/** The figures of a page, in pixels of the scan, from top to bottom. */
export function findFigures(layout: Layout, cells: Cells): Box[] {
	if (!layout.pictures.length) return []
	const { width, height } = cells
	// The paper around each cell: scans get darker towards the binding.
	const paper = spread(cells, 20, true)
	const dark = cells.data.map((v, i) => (v < paper[i]! * 0.85 ? 1 : 0))
	const words = layout.paragraphs
		.flatMap((p) => p.lines.flatMap((l) => l.words))
		.filter((w) => w.confidence >= SURE)
	for (const w of words)
		for (let y = Math.floor(w.top / CELL) - 1; y <= w.bottom / CELL + 1; y++)
			for (let x = Math.floor(w.left / CELL) - 1; x <= w.right / CELL + 1; x++)
				if (x >= 0 && y >= 0 && x < width && y < height) dark[y * width + x] = 0
	// Shrinking and growing again removes thin lines and specks.
	const thick = spread({ data: dark, width, height }, 1, false)
	const solid = spread({ data: thick, width, height }, 2, true)

	// Connected dark patches; those at the edge are the background of the scan.
	const patches: Box[] = []
	const stack: number[] = []
	for (let start = 0; start < solid.length; start++) {
		if (!solid[start]) continue
		let box: Box = { left: width, top: height, right: 0, bottom: 0 }
		let cellsInside = 0
		solid[start] = 0
		stack.push(start)
		while (stack.length) {
			const i = stack.pop()!
			const x = i % width
			const y = (i - x) / width
			cellsInside++
			box = union(box, { left: x, top: y, right: x + 1, bottom: y + 1 })
			for (const [dx, dy] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			] as const) {
				const [nx, ny] = [x + dx, y + dy]
				if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
				const n = ny * width + nx
				if (solid[n]) {
					solid[n] = 0
					stack.push(n)
				}
			}
		}
		const onPage =
			box.left > 1 && box.top > 1 && box.right < width - 1 && box.bottom < height - 1
		if (onPage && cellsInside > MIN_FILL * area(box))
			patches.push({
				left: box.left * CELL,
				top: box.top * CELL,
				right: box.right * CELL,
				bottom: box.bottom * CELL,
			})
	}

	const page = area(layout)
	const side = MIN_SIDE * Math.min(layout.right, layout.bottom)
	// Patches in one picture area belong together, like the pieces on a plate.
	const figures = mergeTouching(layout.pictures).flatMap((picture) => {
		const inside = patches.filter(
			(p) =>
				p.right - p.left > side / 3 &&
				p.bottom - p.top > side / 3 &&
				intersects(picture, {
					left: (p.left + p.right) / 2,
					right: (p.left + p.right) / 2,
					top: (p.top + p.bottom) / 2,
					bottom: (p.top + p.bottom) / 2,
				}),
		)
		return inside.length ? [inside.reduce(union)] : []
	})
	const isFigure = (f: Box) => {
		if (f.right - f.left < side || f.bottom - f.top < side || area(f) < MIN_AREA * page)
			return false
		const text = words
			.filter((w) => intersects(w, f))
			.map(area)
			.reduce((a, b) => a + b, 0)
		return text < MAX_TEXT * area(f)
	}
	return mergeTouching(figures)
		.filter(isFigure)
		.sort((a, b) => a.top - b.top || a.left - b.left)
}

/** Mean length of the lines, in characters, from which on a paragraph counts as running text. */
const RUNNING_TEXT = 25

/** Whether running text stands side by side, as in a newspaper. */
export function hasTextColumns({ paragraphs }: Layout): boolean {
	const running = paragraphs.filter(
		({ lines }) =>
			lines.length >= 3 &&
			lines.reduce((sum, l) => sum + l.words.map((w) => w.text).join(' ').length, 0) /
				lines.length >=
				RUNNING_TEXT,
	)
	return running.some((a) =>
		running.some(
			(b) =>
				a.right < b.left &&
				Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
					3 * (a.lines[0]!.bottom - a.lines[0]!.top),
		),
	)
}
