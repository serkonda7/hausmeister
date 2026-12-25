// A map entry as anyone with its public link sees it.
import { m } from 'shared/src/paraglide/messages'
import type { SharedSite } from 'shared/src/shares/types'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { SiteMap } from '~/components/map/site-map'
import { Article, sourceAnchor } from '~/components/sites/article'
import { SiteFactList } from '~/components/sites/facts'
import { partAnchor, partMarkers, SitePartList } from '~/components/sites/parts'
import { SiteTimeline } from '~/components/sites/timeline'
import { PageHeader } from '~/components/ui/page-header'
import {
	SITE_CATEGORY_ICONS,
	siteCategoryLabel,
	siteConditionLabel,
	siteHeritageLabel,
} from '~/lib/sites/labels'
import { SharedPhotos } from './shared-photos'

export function SharedSiteView(props: { token: string; site: SharedSite }) {
	const s = () => props.site
	/** The part whose pin was tapped. */
	const [selected, setSelected] = createSignal<string>()
	const markers = createMemo(() => [
		{
			id: 'site',
			lat: s().lat,
			lng: s().lng,
			label: s().name,
			gone: s().condition === 'gone',
			icon: SITE_CATEGORY_ICONS[s().category],
		},
		...partMarkers(s().parts),
	])
	function showPart(id: string) {
		if (id === 'site') return
		setSelected(id)
		document.getElementById(partAnchor(id))?.scrollIntoView({ block: 'center' })
	}
	const subtitle = () =>
		[
			siteCategoryLabel(s().category),
			s().condition && siteConditionLabel(s().condition!),
			s().heritage && siteHeritageLabel(s().heritage!),
		]
			.filter(Boolean)
			.join(' · ')
	return (
		<article class="stack gap-4">
			<PageHeader
				title={s().name}
				description={subtitle()}
				note={s().aliases ? m.site_also_known({ names: s().aliases! }) : undefined}
			/>
			<div class="site-layout">
				<div class="site-main">
					<div class="site-media">
						<SharedPhotos token={props.token} name={s().name} photos={s().photos} />
					</div>
					<div class="site-text stack gap-4">
						<Show when={s().summary}>
							<p class="site-summary break">{s().summary}</p>
						</Show>
						<Article markdown={s().article} sources={s().sources} />
						<SiteTimeline site={s()} />
						<Show when={s().parts.length}>
							<section class="page-section" aria-labelledby="site-parts">
								<h2 id="site-parts" class="section-title">
									{m.site_parts()}
								</h2>
								<SitePartList parts={s().parts} selected={selected()} />
							</section>
						</Show>
						<Show when={s().sources.length}>
							<section class="page-section" aria-labelledby="site-sources">
								<h2 id="site-sources" class="section-title">
									{m.site_sources()}
								</h2>
								<ol class="sources">
									<For each={s().sources}>
										{(q) => (
											<li
												id={sourceAnchor(q.number)}
												tabindex={-1}
												class="source"
											>
												<span class="source-number">{q.number}.</span>
												<div class="stack gap-1">
													<p class="break">{q.text}</p>
													<Show when={q.url}>
														{(url) => (
															<a
																href={url()}
																class="link small break-all touch-line"
																target="_blank"
																rel="noopener noreferrer"
															>
																{url()}
															</a>
														)}
													</Show>
												</div>
											</li>
										)}
									</For>
								</ol>
							</section>
						</Show>
					</div>
				</div>
				<div class="site-side">
					<section class="site-facts stack gap-3" aria-label={m.site_facts()}>
						<div class="shared-map">
							<SiteMap
								view={
									s().parts.length
										? 'fit'
										: { lat: s().lat, lng: s().lng, zoom: 13 }
								}
								parts={s().parts.length > 0}
								markers={markers()}
								selectedId={selected()}
								onSelect={showPart}
							/>
						</div>
						<SiteFactList site={s()} />
					</section>
				</div>
			</div>
		</article>
	)
}
