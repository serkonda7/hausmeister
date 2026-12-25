// A site article: the Markdown subset of lib/sites/markdown.ts as elements.
// Citations [^n] jump to source n in the list (components/sites/sources.tsx) and
// back; a number without a source stays plain text. Also the editor's preview.
//
//   <Article markdown={site.article} sources={site.sources} />
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, type JSX, Show } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import { type Inline, parseMarkdown } from '~/lib/sites/markdown'

export const sourceAnchor = (number: number) => `source-${number}`
export const citeAnchor = (number: number) => `cite-${number}`

/** Scrolls to and focuses an element by id, without touching the URL. */
export function jumpTo(id: string) {
	const el = document.getElementById(id)
	el?.scrollIntoView({ block: 'center' })
	el?.focus({ preventScroll: true })
}

/**
 * Inline Markdown as elements. `known`: the numbers that have a source. Only the
 * first citation of a source, one not yet in `cited`, gets the id its "back"
 * button returns to.
 */
export const renderInlines = (
	nodes: Inline[],
	known: ReadonlySet<number>,
	cited: Set<number>,
): JSX.Element => (
	<For each={nodes}>
		{(n) => {
			switch (n.type) {
				case 'text':
					return n.text
				case 'bold':
					return <strong>{renderInlines(n.children, known, cited)}</strong>
				case 'italic':
					return <em>{renderInlines(n.children, known, cited)}</em>
				case 'link':
					return (
						<a
							href={n.href}
							class="link-underlined"
							target="_blank"
							rel="noopener noreferrer"
						>
							{renderInlines(n.children, known, cited)}
						</a>
					)
				default: {
					if (!known.has(n.number)) return `[^${n.number}]`
					const first = !cited.has(n.number)
					cited.add(n.number)
					return (
						<sup>
							<a
								id={first ? citeAnchor(n.number) : undefined}
								href={`#${sourceAnchor(n.number)}`}
								class="cite link focus-ring"
								aria-label={m.site_cite_label({ number: n.number })}
								onClick={(e) => {
									e.preventDefault()
									jumpTo(sourceAnchor(n.number))
								}}
							>
								{n.number}
							</a>
						</sup>
					)
				}
			}
		}}
	</For>
)

export function Article(props: {
	markdown: string
	sources?: readonly { number: number }[]
	/** The address of a picture `![](name)`. Without it pictures stay text. */
	pictureUrl?: (name: string) => string | undefined
}) {
	const blocks = createMemo(() => parseMarkdown(props.markdown, !!props.pictureUrl))
	const known = createMemo(() => new Set(props.sources?.map((s) => s.number)))

	const inlines = (nodes: Inline[], cited: Set<number>) => renderInlines(nodes, known(), cited)

	const rendered = createMemo(() => {
		const cited = new Set<number>()
		return blocks().map((b) => {
			switch (b.type) {
				case 'heading':
					return (
						<Dynamic component={b.level === 2 ? 'h2' : 'h3'}>
							{inlines(b.children, cited)}
						</Dynamic>
					)
				case 'paragraph':
					return <p>{inlines(b.children, cited)}</p>
				case 'quote':
					return <blockquote>{inlines(b.children, cited)}</blockquote>
				case 'picture': {
					const url = props.pictureUrl?.(b.name)
					return url ? (
						<img
							src={url}
							alt={b.alt || m.site_article_picture()}
							loading="lazy"
							decoding="async"
						/>
					) : (
						<p class="hint">{m.site_article_picture_missing({ name: b.name })}</p>
					)
				}
				default:
					return (
						<Dynamic
							component={b.ordered ? 'ol' : 'ul'}
							start={b.ordered ? b.start : undefined}
						>
							<For each={b.items}>{(item) => <li>{inlines(item, cited)}</li>}</For>
						</Dynamic>
					)
			}
		})
	})

	return (
		<Show when={props.markdown.trim()}>
			<div class="article">{rendered()}</div>
		</Show>
	)
}
