// The Markdown subset of site articles, parsed into plain data (rendered by
// components/sites/article.tsx without innerHTML). Blocks: paragraphs, ## and ###
// headings, bullet and numbered lists, quotes. Inline: **bold**, *italic*,
// [text](https://…) and [^n] citations. Anything else stays text. Scanned documents
// (`pictures`) also have ![](name) on a line of its own. Line breaks inside a paragraph
// or quote stay in its text; HTML shows them as spaces unless CSS says otherwise.

export type Inline =
	| { type: 'text'; text: string }
	| { type: 'bold' | 'italic'; children: Inline[] }
	| { type: 'link'; href: string; children: Inline[] }
	| { type: 'cite'; number: number }

export type Block =
	| { type: 'heading'; level: 2 | 3; children: Inline[] }
	| { type: 'paragraph'; children: Inline[] }
	| { type: 'quote'; children: Inline[] }
	| { type: 'picture'; name: string; alt: string }
	| { type: 'list'; ordered: boolean; start: number; items: Inline[][] }

// Sticky patterns, tried at one position. Inner lengths are capped so that a long
// run of unclosed markers cannot make parsing quadratic in the article's size.
const ESCAPE = /\\([\\*_[\]#><`+=~.)-])/y
const CITE = /\[\^(\d{1,6})\]/y
const LINK = /\[((?:\\.|[^\]\\]){1,500})\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\)){1,1000})\)/iy
const BOLD = /\*\*(?=\S)([\s\S]{1,2000}?)(?<=\S)\*\*(?!\*)/y
const STAR = /\*(?=[^\s*])((?:\*\*|[^*]){1,2000}?)(?<=[^\s])\*(?!\*)/y
const UNDERSCORE = /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]{1,2000}?)(?<=\S)_(?![\p{L}\p{N}_])/uy

const at = (re: RegExp, s: string, i: number) => {
	re.lastIndex = i
	return re.exec(s)
}

export function parseInline(s: string): Inline[] {
	const out: Inline[] = []
	let text = ''
	const push = (node: Inline) => {
		if (text) out.push({ type: 'text', text })
		text = ''
		out.push(node)
	}
	for (let i = 0; i < s.length;) {
		const c = s[i]!
		let match: RegExpExecArray | null = null
		if (c === '\\' && (match = at(ESCAPE, s, i))) {
			text += match[1]
		} else if (c === '[' && (match = at(CITE, s, i))) {
			push({ type: 'cite', number: Number(match[1]) })
		} else if (c === '[' && (match = at(LINK, s, i))) {
			push({ type: 'link', href: match[2]!, children: parseInline(match[1]!) })
		} else if (c === '*' && (match = at(BOLD, s, i))) {
			push({ type: 'bold', children: parseInline(match[1]!) })
		} else if (
			(c === '*' && (match = at(STAR, s, i))) ||
			(c === '_' && (match = at(UNDERSCORE, s, i)))
		) {
			push({ type: 'italic', children: parseInline(match[1]!) })
		}
		if (match) i += match[0].length
		else {
			text += c
			i++
		}
	}
	if (text) out.push({ type: 'text', text })
	return out
}

const HEADING = /^(#{2,3})\s+(.+)$/
const BULLET = /^\s{0,3}[-*]\s+(.*)$/
const NUMBER = /^\s{0,3}(\d{1,6})[.)]\s+(.*)$/
const PICTURE = /^!\[([^\]\n]*)\]\(([\w.-]+)\)\s*$/
const QUOTE = /^\s{0,3}>\s?(.*)$/

export function parseMarkdown(source: string, pictures = false): Block[] {
	const lines = source.replace(/\r\n?/g, '\n').split('\n')
	const blocks: Block[] = []
	let i = 0
	const blank = (line: string) => !line.trim()
	const starts = (line: string) =>
		HEADING.test(line) ||
		BULLET.test(line) ||
		NUMBER.test(line) ||
		QUOTE.test(line) ||
		(pictures && PICTURE.test(line))
	while (i < lines.length) {
		const line = lines[i]!
		let match: RegExpExecArray | null
		if (blank(line)) {
			i++
		} else if ((match = HEADING.exec(line))) {
			blocks.push({
				type: 'heading',
				level: match[1]!.length as 2 | 3,
				children: parseInline(match[2]!.trim()),
			})
			i++
		} else if (pictures && (match = PICTURE.exec(line))) {
			blocks.push({ type: 'picture', alt: match[1]!, name: match[2]! })
			i++
		} else if (BULLET.test(line) || NUMBER.test(line)) {
			const ordered = !BULLET.test(line)
			const pattern = ordered ? NUMBER : BULLET
			const items: string[] = []
			const start = ordered ? Number(NUMBER.exec(line)![1]) : 1
			while (i < lines.length) {
				const current = lines[i]!
				if ((match = pattern.exec(current))) items.push(match[ordered ? 2 : 1]!)
				// An indented line continues the entry above.
				else if (/^\s{2,}\S/.test(current) && !starts(current))
					items[items.length - 1] += ` ${current.trim()}`
				else break
				i++
			}
			blocks.push({ type: 'list', ordered, start, items: items.map(parseInline) })
		} else {
			const quote = QUOTE.test(line)
			const text: string[] = []
			while (i < lines.length && !blank(lines[i]!)) {
				const current = lines[i]!
				if (quote) {
					if (!(match = QUOTE.exec(current))) break
					text.push(match[1]!)
				} else {
					if (text.length && starts(current)) break
					text.push(current)
				}
				i++
			}
			blocks.push({
				type: quote ? 'quote' : 'paragraph',
				children: parseInline(text.join('\n').trim()),
			})
		}
	}
	return blocks
}
