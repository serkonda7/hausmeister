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
}) {
	return (
		<ul class="sitelist-rows" aria-label={props.label}>
			<For each={props.entries}>
				{(entry) => (
					<li>
						<EntryLink
							entry={entry}
							distance={props.distance?.(entry)}
							search={props.search}
							details
						/>
						<EntryMapLink entry={entry} search={props.search} />
					</li>
				)}
			</For>
		</ul>
	)
}

/** Cover and name, if wanted with details and summary. Leads to the site, or for a pin to the map. */
export function EntryLink(props: {
	entry: MapEntry
	distance?: number
	search?: SiteListSearch
	details?: boolean
}) {
	return (
		<Show
			when={isPin(props.entry) ? props.entry : undefined}
			fallback={
				<SiteLink
					site={props.entry as SiteListRow}
					distance={props.distance}
					details={props.details}
				/>
			}
		>
			{(pin) => (
				<PinLink
					pin={pin()}
					distance={props.distance}
					search={props.search}
					details={props.details}
				/>
			)}
		</Show>
	)
}

/** A site's button to the map; a pin's row leads there already. */
export function EntryMapLink(props: { entry: MapEntry; search?: SiteListSearch }) {
	const label = () => m.sites_row_map({ name: props.entry.name })
	return (
		<Show when={!isPin(props.entry)}>
			<Link
				to="/map"
				search={{ ...props.search, site: props.entry.id }}
				class={`${buttonVariants({ variant: 'ghost', size: 'icon' })} sitelist-map`}
				aria-label={label()}
				title={label()}
			>
				<Icon name="map" size={20} />
			</Link>
		</Show>
	)
}

/** A pin has no page: the map shows it. */
function PinLink(props: {
	pin: MapPinRow
	distance?: number
	search?: SiteListSearch
	details?: boolean
}) {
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
				<Show when={props.details}>
					<span class="fine-print">{pinMeta(props.pin, props.distance)}</span>
				</Show>
			</span>
		</Link>
	)
}

function SiteLink(props: { site: SiteListRow; distance?: number; details?: boolean }) {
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
				<Show when={props.details}>
					<span class="fine-print">{siteMeta(props.site, props.distance)}</span>
				</Show>
			</span>
			<Show when={props.details && props.site.summary}>
				<span class="fine-print sitelist-summary">{props.site.summary}</span>
			</Show>
		</Link>
	)
}
