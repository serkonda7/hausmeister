// Scanned pages found by the search, below the document they are in.
import { Link } from '@tanstack/solid-router'
import { citationText } from 'shared/src/bibliography/citation'
import {
	MAX_HITS_PER_DOCUMENT,
	originalPageUrl,
	type PageHits,
} from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { createPageSearch } from '~/lib/bibliography/page-search'
import { actionErrorText } from '~/lib/run-action'

export function PageHitList(props: { documents: readonly PageHits[]; q: string }) {
	return (
		<ul class="divided" aria-label={m.spurnase_search_pages()}>
			<For each={props.documents}>{(d) => <DocumentHits document={d} q={props.q} />}</For>
		</ul>
	)
}

function DocumentHits(props: { document: PageHits; q: string }) {
	const entry = () => props.document.entry
	const [showAll, setShowAll] = createSignal(false)
	const all = createPageSearch(
		() => props.q,
		() => (showAll() ? entry().id : undefined),
	)
	const pages = () => all.hits()?.[0]?.pages ?? props.document.pages
	return (
		<li class="page-hits">
			<div class="cluster align-baseline">
				<h3 class="push-left medium break">{citationText(entry())}</h3>
				<span class="hint">
					{props.document.total === 1
						? m.spurnase_search_pages_one()
						: m.spurnase_search_pages_other({ count: props.document.total })}
				</span>
			</div>
			<ul>
				<For each={pages()}>
					{(page) => (
						<li class="page-hit">
							<Link
								to="/bibliography/$entryId"
								params={{ entryId: entry().id }}
								search={{ page: page.number, q: props.q }}
								class="nav-row grow focus-ring"
							>
								<span class="page-hit-number hint">
									{m.bib_doc_page({ number: page.number })}
								</span>
								<span class="small grow break">
									<For each={page.snippet}>
										{(part) =>
											part.hit ? <mark>{part.text}</mark> : part.text
										}
									</For>
								</span>
							</Link>
							<Show when={originalPageUrl(entry().url, page.number)}>
								{(url) => (
									<a
										href={url()}
										class="page-hit-original link small touch-line"
										target="_blank"
										rel="noopener noreferrer"
										aria-label={m.bib_doc_original_label({
											number: page.number,
										})}
									>
										{m.bib_doc_original()}{' '}
										<Icon name="external-link" class="icon-inline" />
									</a>
								)}
							</Show>
						</li>
					)}
				</For>
			</ul>
			<Show when={props.document.total > props.document.pages.length && !showAll()}>
				<Button
					variant="link"
					class="inline-link-button small"
					onClick={() => setShowAll(true)}
				>
					{props.document.total > MAX_HITS_PER_DOCUMENT
						? m.spurnase_search_pages_first({ count: MAX_HITS_PER_DOCUMENT })
						: m.spurnase_search_pages_all({ count: props.document.total })}
				</Button>
			</Show>
			<QueryStatus
				pending={showAll() && all.pending()}
				error={showAll() && all.error() ? actionErrorText(all.error()) : undefined}
			/>
		</li>
	)
}
