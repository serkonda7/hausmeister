// The selected site below the map: what it is, "open" and the way there.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { Show } from 'solid-js'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS, siteAccessLabel } from '~/lib/sites/labels'
import { siteMeta } from './map-text'
import { routeUrl } from './position-parse'

export function MapCard(props: {
	site: SiteListRow
	distance?: number
	canEdit: boolean
	/** Starts the search around it; left out if that is on already. */
	onNear?: () => void
	onClose: () => void
}) {
	return (
		<section class="mappage-card" aria-label={props.site.name}>
			<Show
				when={props.site.coverPhotoId}
				fallback={
					<span class="mappage-cover mappage-cover-empty">
						<Icon name={SITE_CATEGORY_ICONS[props.site.category]} size={28} />
					</span>
				}
			>
				{(photo) => (
					<img class="mappage-cover" src={sitePhotoUrl(photo(), 'thumb')} alt="" />
				)}
			</Show>
			<div class="mappage-card-text stack gap-0">
				<h2 class="semibold break">{props.site.name}</h2>
				<p class="fine-print">{siteMeta(props.site, props.distance)}</p>
				<Show when={props.site.access}>
					{(access) => (
						<p class="fine-print">
							{m.site_access()}: {siteAccessLabel(access())}
						</p>
					)}
				</Show>
				<Show when={props.site.summary}>
					<p class="small mappage-summary">{props.site.summary}</p>
				</Show>
			</div>
			<button
				type="button"
				class="mappage-card-close focus-ring"
				aria-label={m.common_close()}
				onClick={() => props.onClose()}
			>
				<Icon name="x" size={18} />
			</button>
			<div class="mappage-card-actions">
				<Link
					to="/sites/$siteId"
					params={{ siteId: props.site.id }}
					class={buttonVariants()}
				>
					{m.mappage_open()}
				</Link>
				<a
					href={routeUrl(props.site)}
					class={buttonVariants({ variant: 'outline', size: 'icon' })}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={m.site_route()}
					title={m.site_route()}
				>
					<Icon name="route" size={18} />
				</a>
				<Show when={props.onNear}>
					<Button
						variant="outline"
						size="icon"
						aria-label={m.sites_near_search()}
						title={m.sites_near_search()}
						onClick={() => props.onNear?.()}
					>
						<Icon name="radar" size={18} />
					</Button>
				</Show>
				<Show when={props.canEdit}>
					<Link
						to="/sites/$siteId/edit"
						params={{ siteId: props.site.id }}
						class={buttonVariants({ variant: 'outline', size: 'icon' })}
						aria-label={m.item_action_edit()}
						title={m.item_action_edit()}
					>
						<Icon name="pencil" size={18} />
					</Link>
				</Show>
			</div>
		</section>
	)
}
