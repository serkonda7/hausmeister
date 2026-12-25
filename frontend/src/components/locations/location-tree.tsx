// Nested list of locations with visible item counts (incl. sub-locations).
import { Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import type { LocationNode, LocationSummary } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { LOCATION_KIND_ICONS, locationKindLabel } from '~/lib/items/labels'
import { LocationThumb } from './location-thumb'

export function LocationTree(props: {
	nodes: (LocationNode | (LocationSummary & { children?: LocationNode[] }))[]
	label?: string
}) {
	return (
		<ul class="stack gap-1" aria-label={props.label}>
			<For each={props.nodes}>
				{(n) => (
					<li>
						<Link
							to="/locations/$locationId"
							params={{ locationId: n.id }}
							class="nav-row focus-ring"
						>
							<Show when={n.kind}>
								{(k) => (
									<span class="no-shrink row hint" title={locationKindLabel(k())}>
										<Icon name={LOCATION_KIND_ICONS[k()]} size={16} />
										<span class="sr-only">{locationKindLabel(k())}: </span>
									</span>
								)}
							</Show>
							<span class="grow break medium">{n.name}</span>
							<Show when={n.coverPhotoId}>
								{(id) => <LocationThumb photoId={id()} />}
							</Show>
							<span class="no-shrink hint">
								<span class="sr-only">{m.locations_items_total()}: </span>
								{formatNumber(n.totalCount)}
							</span>
						</Link>
						<Show when={n.children?.length}>
							<div class="tree-children">
								<LocationTree nodes={n.children ?? []} />
							</div>
						</Show>
					</li>
				)}
			</For>
		</ul>
	)
}
