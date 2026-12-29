// The picture of a scanned page, its recognized words invisibly over it so that they
// can be selected and copied, and marks on the words a search found.
import { useQuery } from '@tanstack/solid-query'
import { type DocumentPageRow, pageScanUrl } from 'shared/src/bibliography/document'
import {
	findMarks,
	type PlacedLine,
	type PlacedWord,
	POSITION_UNITS,
} from 'shared/src/bibliography/words'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createMemo, createSignal, For, onCleanup, onMount } from 'solid-js'
import { pageWordsQuery } from '~/lib/bibliography/queries'
import { steadyData } from '~/lib/steady-data'

/** Words are loaded this far before their page comes into view. */
const NEAR = '1500px 0px'

/** A position across or down the page as a CSS percentage. */
const percent = (units: number) => `${(units / POSITION_UNITS) * 100}%`

let pen: CanvasRenderingContext2D | null | undefined
/** How wide a text is set, in em of the overlay's font (sites.css). The ratio holds at every size. */
function measure(text: string) {
	if (pen === undefined) {
		pen = document.createElement('canvas').getContext('2d')
		if (pen) pen.font = '100px sans-serif'
	}
	return (pen?.measureText(text).width ?? 0) / 100 || text.length / 2
}

/** The words of a line that have a place. Those without one (inserted) join a neighbour. */
function placed(line: PlacedLine): PlacedWord[] {
	const words: PlacedWord[] = []
	let before = ''
	for (const word of line) {
		if (!word.text) continue
		const last = words.at(-1)
		if (word.width) {
			words.push({ ...word, text: before + word.text })
			before = ''
		} else if (last) last.text += ` ${word.text}`
		else before += `${word.text} `
	}
	const spot = !words.length && before && line.find((w) => w.width)
	if (spot) words.push({ ...spot, text: before.trim() })
	return words
}

const middle = (w: PlacedWord) => w.y + w.height / 2

function rows(lines: readonly PlacedLine[]) {
	const all = lines
		.map(placed)
		.filter((words) => words.length)
		.map((words) => {
			const height = words.map((w) => w.height).sort((a, b) => a - b)[words.length >> 1]!
			const last = words.at(-1)!
			const top = middle(words[0]!) - height / 2
			return { words, height, top, x: words[0]!.x, right: last.x + last.width }
		})
	return all.map((row, i) => {
		// Reaches down to the next line when that is close, so that dragging does not jump.
		const next = all[i + 1]
		const step = next ? next.top - row.top : 0
		const close =
			next &&
			step > row.height / 2 &&
			step < 2 * row.height &&
			next.x < row.right &&
			next.right > row.x
		return { ...row, reach: close ? step : row.height }
	})
}

export function PageScan(props: {
	page: DocumentPageRow
	/** Of a search, see `searchTerms`. */
	terms: readonly string[]
	/** Called with the first mark, as soon as there is one. */
	reveal?: (mark: HTMLElement) => void
}) {
	let box!: HTMLDivElement
	const [near, setNear] = createSignal(false)
	onMount(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return
				setNear(true)
				observer.disconnect()
			},
			{ rootMargin: NEAR },
		)
		// The page's section: what is inside one out of sight is not laid out.
		observer.observe(box.closest('section') ?? box)
		onCleanup(() => observer.disconnect())
	})
	const q = useQuery(() => ({
		...pageWordsQuery(props.page.id, props.page.version),
		enabled: near() && props.page.hasWords,
	}))
	const lines = steadyData(q)
	const text = createMemo(() => rows(lines() ?? []))
	const marks = createMemo(() => findMarks(lines() ?? [], props.terms))
	/** Height of the page for a width of 1. */
	const ratio = () => props.page.height / props.page.width
	// Sizes in parts of the box's width (cqw), so nothing is measured again when it changes.
	const across = (units: number) => (units / POSITION_UNITS) * 100
	const down = (units: number) => across(units) * ratio()

	createEffect(() => {
		if (!marks().length || !props.reveal) return
		const first = box.querySelector<HTMLElement>('.doc-mark')
		if (first) props.reveal(first)
	})

	return (
		<div ref={box} class="doc-scan">
			<img
				src={pageScanUrl(props.page.id)}
				alt={m.bib_doc_scan_alt({ number: props.page.number })}
				width={props.page.width}
				height={props.page.height}
				loading="lazy"
				decoding="async"
			/>
			<For each={marks()}>
				{(mark) => (
					// A little larger than the word, as if drawn with a highlighter.
					<div
						class="doc-mark"
						aria-hidden="true"
						style={{
							left: percent(mark.x - 25),
							top: percent(mark.y - mark.height * 0.08),
							width: percent(mark.width + 50),
							height: percent(mark.height * 1.16),
						}}
					/>
				)}
			</For>
			<div class="doc-words">
				<For each={text()}>
					{(row) => (
						<div
							class="doc-line"
							style={{
								left: percent(row.x),
								top: percent(row.top),
								'font-size': `${down(row.height)}cqw`,
								'line-height': `${down(row.reach)}cqw`,
							}}
						>
							<For each={row.words}>
								{(word, i) => {
									const next = row.words[i() + 1]
									const advance = next ? Math.max(0, next.x - word.x) : word.width
									const scale =
										across(word.width) / (measure(word.text) * down(row.height))
									const gap = across(Math.max(0, advance - word.width)) / scale
									return (
										<span
											class="doc-word"
											style={{
												width: `${across(advance)}cqw`,
												top: `${down(middle(word) - row.top - row.height / 2)}cqw`,
											}}
										>
											<span style={{ transform: `scaleX(${scale})` }}>
												{word.text}
												{/* The space fills the gap to the next word. */}
												{next && (
													<span
														style={{
															'word-spacing': `calc(${gap}cqw - ${measure(' ')}em)`,
														}}
													>
														{' '}
													</span>
												)}
											</span>
										</span>
									)
								}}
							</For>
							{/* Copied text keeps the lines: positioned blocks alone do not. */}
							<br />
						</div>
					)}
				</For>
			</div>
		</div>
	)
}
