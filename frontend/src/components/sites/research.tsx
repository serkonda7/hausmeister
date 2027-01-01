// Where to look up maps and nearby places of a site; closes the text column.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { geoportalUrl } from './position-parse'

export function SiteResearch(props: {
	site: SiteDetail
	/** Nothing written yet: the links are the next step. */
	open: boolean
}) {
	return (
		<section class="page-section">
			<details class="site-research" open={props.open}>
				<summary class="section-title focus-ring">{m.site_research()}</summary>
				<a
					class="link small touch-line"
					href={geoportalUrl(props.site)}
					target="_blank"
					rel="noopener noreferrer"
				>
					{m.site_research_geoportal()}{' '}
					<Icon name="external-link" size={14} class="icon-inline" />
				</a>
				<Show when={props.site.level !== 'view'}>
					<Link
						to="/sites/$siteId/nearby"
						params={{ siteId: props.site.id }}
						class="link small touch-line"
					>
						{m.sitenearby_title()}
					</Link>
				</Show>
				<p class="hint">{m.site_research_height()}</p>
			</details>
		</section>
	)
}
