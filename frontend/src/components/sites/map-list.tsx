// The list beside (phones: instead of) the map. Selection goes both ways: a row
// selects its pin, a selected pin scrolls its row into view.
import type { SiteListRow } from 'shared/src/sites/types'
import { createEffect, For, on } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { siteMeta } from './map-text'

export function MapList(props: {
	sites: SiteListRow[]
	label: string
	selected?: string
	/** The list is on screen (phones switch between list and map). */
	shown: boolean
	distance: (site: SiteListRow) => number | undefined
	onSelect: (id: string) => void
}) {
	let list!: HTMLUListElement
	createEffect(
		on(
			() => [props.selected, props.shown, props.sites.length] as const,
			([id, shown]) => {
				if (!id || !shown) return
				queueMicrotask(() =>
					list
						.querySelector(`[data-site="${CSS.escape(id)}"]`)
						?.scrollIntoView({ block: 'nearest' }),
				)
			},
		),
	)

	return (
		<ul ref={list} class="mappage-rows" aria-label={props.label}>
			<For each={props.sites}>
				{(site) => (
					<li>
						<button
							type="button"
							class="mappage-row"
							data-site={site.id}
							aria-current={props.selected === site.id ? 'true' : undefined}
							onClick={() => props.onSelect(site.id)}
						>
							<span
								class="mappage-row-icon"
								classList={{
									gone: site.condition === 'gone',
									unconfirmed: site.unconfirmed,
								}}
							>
								<Icon name={SITE_CATEGORY_ICONS[site.category]} size={20} />
							</span>
							<span class="stack gap-0">
								<span class="medium break">{site.name}</span>
								<span class="fine-print">
									{siteMeta(site, props.distance(site))}
								</span>
							</span>
						</button>
					</li>
				)}
			</For>
		</ul>
	)
}
