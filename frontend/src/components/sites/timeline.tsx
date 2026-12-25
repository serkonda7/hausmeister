// The usage history of a site: dated events under the article. Their citations
// share the article's sources.
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createMemo, For, Show } from 'solid-js'
import { parseInline } from '~/lib/sites/markdown'
import { renderInlines } from './article'

export function SiteTimeline(props: {
	site: Pick<SiteDetail, 'article' | 'timeline'> & { sources: readonly { number: number }[] }
}) {
	const events = createMemo(() => {
		const known = new Set(props.site.sources.map((s) => s.number))
		// A source the article cites already leads back there.
		const cited = new Set(
			[...props.site.article.matchAll(/\[\^(\d{1,6})\]/g)].map((c) => Number(c[1])),
		)
		return props.site.timeline.map((e) => ({
			date: e.date,
			text: renderInlines(parseInline(e.text), known, cited),
		}))
	})
	return (
		<Show when={events().length}>
			<section class="page-section" aria-labelledby="site-timeline">
				<h2 id="site-timeline" class="section-title">
					{m.site_timeline()}
				</h2>
				<ol class="timeline">
					<For each={events()}>
						{(e) => (
							<li class="timeline-event">
								<p class="small medium break">{e.date}</p>
								<p class="break">{e.text}</p>
							</li>
						)}
					</For>
				</ol>
			</section>
		</Show>
	)
}
