// Line diff of two article versions (longest common subsequence).

export type DiffLine = { type: 'same' | 'add' | 'remove'; text: string }
export type DiffChunk = DiffLine | { type: 'skip'; count: number }

/** Above this many cells the middle part is shown as replaced as a whole. */
const MAX_CELLS = 4_000_000

export function diffLines(before: string, after: string): DiffLine[] {
	const split = (s: string) => (s ? s.replace(/\r\n?/g, '\n').split('\n') : [])
	const a = split(before)
	const b = split(after)
	let start = 0
	while (start < a.length && start < b.length && a[start] === b[start]) start++
	let endA = a.length
	let endB = b.length
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--
		endB--
	}
	const same = (text: string): DiffLine => ({ type: 'same', text })
	const out = a.slice(0, start).map(same)
	const x = a.slice(start, endA)
	const y = b.slice(start, endB)
	const width = y.length + 1
	const table =
		x.length * y.length <= MAX_CELLS ? new Uint32Array((x.length + 1) * width) : undefined
	if (table) {
		for (let i = x.length - 1; i >= 0; i--)
			for (let j = y.length - 1; j >= 0; j--)
				table[i * width + j] =
					x[i] === y[j]
						? table[(i + 1) * width + j + 1]! + 1
						: Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!)
	}
	let i = 0
	let j = 0
	while (i < x.length || j < y.length) {
		if (table && i < x.length && j < y.length && x[i] === y[j]) {
			out.push(same(x[i]!))
			i++
			j++
		} else if (
			i < x.length &&
			(j >= y.length || !table || table[(i + 1) * width + j]! >= table[i * width + j + 1]!)
		) {
			out.push({ type: 'remove', text: x[i++]! })
		} else {
			out.push({ type: 'add', text: y[j++]! })
		}
	}
	return out.concat(a.slice(endA).map(same))
}

/** Unchanged runs away from a change collapse into one `skip` entry. */
export function collapseDiff(lines: readonly DiffLine[], context = 2): DiffChunk[] {
	const keep = lines.map((l) => l.type !== 'same')
	const near = keep.map((_, i) =>
		keep.slice(Math.max(0, i - context), i + context + 1).some(Boolean),
	)
	const out: DiffChunk[] = []
	for (const [i, line] of lines.entries()) {
		if (near[i]) out.push(line)
		else {
			const last = out.at(-1)
			if (last?.type === 'skip') last.count++
			else out.push({ type: 'skip', count: 1 })
		}
	}
	return out
}
