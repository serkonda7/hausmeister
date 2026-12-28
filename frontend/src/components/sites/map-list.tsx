// The list beside (phones: instead of) the map. Selection goes both ways: a row
// selects its pin, a selected pin scrolls its row into view.
import { createEffect, For, on } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { SITE_CATEGORY_ICONS } from '~/lib/sites/labels'
import { isPin, type MapEntry, pinMeta, siteMeta } from './map-text'

export function MapList(props: {
	entries: MapEntry[]
	label: string
	selected?: string
	/** The list is on screen (phones switch between list and map). */
	shown: boolean
	distance: (entry: MapEntry) => number | undefined
	onSelect: (id: string) => void
}) {
	let list!: HTMLUListElement
	createEffect(
		on(
			() => [props.selected, props.shown, props.entries.length] as const,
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
			<For each={props.entries}>
				{(entry) => (
					<li>
						<button
							type="button"
							class="mappage-row"
							data-site={entry.id}
							aria-current={props.selected === entry.id ? 'true' : undefined}
							onClick={() => props.onSelect(entry.id)}
						>
							<span
								class="mappage-row-icon"
								classList={{
									personal: isPin(entry),
									gone: !isPin(entry) && entry.condition === 'gone',
									unconfirmed: !isPin(entry) && entry.unconfirmed,
								}}
							>
								<Icon
									name={
										isPin(entry)
											? entry.icon
											: SITE_CATEGORY_ICONS[entry.category]
									}
									size={20}
								/>
							</span>
							<span class="stack gap-0">
								<span class="medium break">{entry.name}</span>
								<span class="fine-print">
									{isPin(entry)
										? pinMeta(entry, props.distance(entry))
										: siteMeta(entry, props.distance(entry))}
								</span>
							</span>
						</button>
					</li>
				)}
			</For>
		</ul>
	)
}
