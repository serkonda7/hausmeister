// Entries as compact rows: sites with cover picture, category and summary, and the family's pins.
import { Link } from '@tanstack/solid-router'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { For, Show } from 'solid-js'
import { buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import type { SiteListSearch } from '~/lib/sites/list-search'
import { isPin, type MapEntry, pinMeta, siteMeta } from './map-text'

export function SiteRows(props: {
	entries: readonly MapEntry[]
	label: string
	/** In meters. */
	distance?: (entry: MapEntry) => number | undefined
	/** The filters the map keeps when an entry opens there. */
	search?: SiteListSearch
	/** Element id of an entry's row. */
	rowId?: (entry: MapEntry) => string
}) {
	return (
		<ul class="sitelist-rows" aria-label={props.label}>
			<For each={props.entries}>
				{(entry) => (
					<li id={props.rowId?.(entry)}>
						{isPin(entry) ? (
							<PinRow
								pin={entry}
								distance={props.distance?.(entry)}
								search={props.search}
							/>
						) : (
							<SiteRow
								site={entry}
								distance={props.distance?.(entry)}
								search={props.search}
							/>
						)}
					</li>
				)}
			</For>
		</ul>
	)
}

/** A pin has no page: the map shows it. */
function PinRow(props: { pin: MapPinRow; distance?: number; search?: SiteListSearch }) {
	return (
		<Link
			to="/map"
			search={{ ...props.search, site: props.pin.id }}
			class="sitelist-row focus-ring"
		>
			<span class="sitelist-cover sitelist-cover-empty sitelist-cover-pin">
				<Icon name={props.pin.icon} size={20} />
			</span>
			<span class="stack gap-0 sitelist-name">
				<span class="medium break">{props.pin.name}</span>
				<span class="fine-print">{pinMeta(props.pin, props.distance)}</span>
			</span>
		</Link>
	)
}

/** The row leads to the site's page, the button beside it to the map. */
function SiteRow(props: { site: SiteListRow; distance?: number; search?: SiteListSearch }) {
	const mapLabel = () => m.sites_row_map({ name: props.site.name })
	return (
		<>
			<Link
				to="/sites/$siteId"
				params={{ siteId: props.site.id }}
				class="sitelist-row focus-ring"
			>
				<Show
					when={props.site.coverPhotoId}
					fallback={
						<span class="sitelist-cover sitelist-cover-empty">
							<Icon name={SITE_CATEGORY_ICONS[props.site.category]} size={20} />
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
				<span class="stack gap-0 sitelist-name">
					<span class="medium break">{props.site.name}</span>
					<span class="fine-print">{siteMeta(props.site, props.distance)}</span>
				</span>
				<Show when={props.site.summary}>
					<span class="fine-print sitelist-summary">{props.site.summary}</span>
				</Show>
			</Link>
			<Link
				to="/map"
				search={{ ...props.search, site: props.site.id }}
				class={`${buttonVariants({ variant: 'ghost', size: 'icon' })} sitelist-map`}
				aria-label={mapLabel()}
				title={mapLabel()}
			>
				<Icon name="map" size={20} />
			</Link>
		</>
	)
}
