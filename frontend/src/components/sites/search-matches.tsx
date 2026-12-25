// The map entries that match the items list's search.
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteListRow } from 'shared/src/sites/types'
import { createMemo, For, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { siteMeta } from './map-text'

const MAX_SHOWN = 5

/** The entries matching `q` by name; none while loading or after a failure. Never suspends. */
export function createSiteMatches(q: () => string) {
	const list = steadyData(useQuery(() => ({ ...sitesQuery(), enabled: !!q() })))
	const search = createSiteSearch(q)
	return createMemo<SiteListRow[]>(() => {
		const found = search.found()
		if (!found) return []
		return (list() ?? [])
			.filter((s) => found.has(s.id))
			.sort((a, b) => a.name.localeCompare(b.name, 'de'))
	})
}

/** " · 2 auf der Karte", a link to the map with the same search. */
export function SiteMatchCount(props: { sites: SiteListRow[]; q: string }) {
	return (
		<Show when={props.sites.length}>
			{' · '}
			<Link to="/map" search={{ q: props.q }} class="link">
				{m.items_map_count({ count: props.sites.length })}
			</Link>
		</Show>
	)
}

export function SiteMatches(props: { sites: SiteListRow[]; q: string }) {
	return (
		<Show when={props.sites.length}>
			<section class="site-matches stack gap-1" aria-labelledby="site-matches">
				<h2 id="site-matches" class="section-title">
					{m.nav_map()}
				</h2>
				<ul class="site-matches-list">
					<For each={props.sites.slice(0, MAX_SHOWN)}>
						{(site) => (
							<li>
								<Link
									to="/sites/$siteId"
									params={{ siteId: site.id }}
									class="site-match focus-ring"
								>
									<Icon name={SITE_CATEGORY_ICONS[site.category]} size={20} />
									<span class="stack gap-0">
										<span class="medium break">{site.name}</span>
										<span class="fine-print">{siteMeta(site)}</span>
									</span>
								</Link>
							</li>
						)}
					</For>
				</ul>
				<Show when={props.sites.length > MAX_SHOWN}>
					<Link to="/map" search={{ q: props.q }} class="link small touch-line">
						{m.items_map_more({ count: props.sites.length })}
					</Link>
				</Show>
			</section>
		</Show>
	)
}
