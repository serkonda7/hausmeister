// The selected site below the map: what it is, "record a visit" and "open".
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { siteQuery } from '~/lib/sites/queries'
import { siteMeta } from './map-text'
import { VisitDialog } from './visit-dialog'

export function MapCard(props: {
	site: SiteListRow
	distance?: number
	/** The map right `write`: whether this entry is theirs to write is asked per entry. */
	writer: boolean
	onClose: () => void
}) {
	const detail = useQuery(() => ({ ...siteQuery(props.site.id), enabled: props.writer }))
	const canEdit = () => props.writer && !!detail.data && detail.data.level !== 'view'
	const [visiting, setVisiting] = createSignal<string>()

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
				<Show when={canEdit()}>
					<Button onClick={() => setVisiting(props.site.id)}>
						<Icon name="check" size={18} />
						{m.mappage_add_visit()}
					</Button>
				</Show>
				<Link
					to="/sites/$siteId"
					params={{ siteId: props.site.id }}
					class={buttonVariants({ variant: canEdit() ? 'outline' : 'default' })}
				>
					{m.mappage_open()}
				</Link>
			</div>
			<VisitDialog
				open={!!visiting()}
				siteId={visiting()}
				onClose={() => setVisiting(undefined)}
			/>
		</section>
	)
}
