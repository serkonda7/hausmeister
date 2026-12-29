// Sites as rows with cover picture, category and summary.
import { Link } from '@tanstack/solid-router'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { For, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { siteMeta } from './map-text'

export function SiteRows(props: {
	sites: readonly SiteListRow[]
	label: string
	/** In meters. */
	distance?: (site: SiteListRow) => number | undefined
}) {
	return (
		<ul class="sitelist-rows" aria-label={props.label}>
			<For each={props.sites}>
				{(site) => (
					<li>
						<SiteRow site={site} distance={props.distance?.(site)} />
					</li>
				)}
			</For>
		</ul>
	)
}

function SiteRow(props: { site: SiteListRow; distance?: number }) {
	return (
		<Link
			to="/sites/$siteId"
			params={{ siteId: props.site.id }}
			class="sitelist-row focus-ring"
		>
			<Show
				when={props.site.coverPhotoId}
				fallback={
					<span class="sitelist-cover sitelist-cover-empty">
						<Icon name={SITE_CATEGORY_ICONS[props.site.category]} size={28} />
					</span>
				}
			>
				{(photo) => (
					<img
						class="sitelist-cover"
						src={sitePhotoUrl(photo(), 'thumb')}
						alt=""
						loading="lazy"
					/>
				)}
			</Show>
			<span class="stack gap-0 grow">
				<span class="medium break">{props.site.name}</span>
				<span class="fine-print">{siteMeta(props.site, props.distance)}</span>
				<Show when={props.site.summary}>
					<span class="small sitelist-summary">{props.site.summary}</span>
				</Show>
			</span>
		</Link>
	)
}
