// Where an item goes: a location from the tree, or inside a container item.
// Used by the item form (create) and the move action on the item page.
//
//   <LocationPicker id="place" value={place()} onChange={setPlace} excludeItemId={item.id} />

import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import type { ItemDetail, LocationNode } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createUniqueId, Show } from 'solid-js'
import { ItemPicker, searchVisibleItems } from '~/components/item-types/pickers'
import { Combobox, type ComboboxOption } from '~/components/ui/combobox'
import { locationsQuery } from '~/lib/items/queries'
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

/** containerItemId "" = "in a container" chosen, but no container picked yet. */
export type Placement = { locationId: string | null; containerItemId: string | null }

export function containerName(d: ItemDetail) {
	const parent = d.path.find((c) => c.kind === 'item' && c.id === d.item.containerItemId)
	return parent?.kind === 'item' ? parent.name : undefined
}

/** Placement -> rpc.items.create / update / move fields. */
export const placementInput = (p: Placement) =>
	p.containerItemId
		? { containerItemId: p.containerItemId }
		: { locationId: p.locationId, containerItemId: null }

/** Combobox options in tree order, labelled with their path; optionally skip a whole subtree. */
export function locationOptions(
	roots: readonly LocationNode[],
	excludeSubtreeOf?: string,
): ComboboxOption[] {
	const options: ComboboxOption[] = []
	const walk = (list: readonly LocationNode[], prefix: string) => {
		for (const n of list) {
			if (n.id === excludeSubtreeOf) continue
			const label = prefix ? `${prefix} › ${n.name}` : n.name
			options.push({ value: n.id, label })
			walk(n.children, label)
		}
	}
	walk(roots, '')
	return options
}

/** Searchable choice over the location tree (labels show the path), for forms and filters. */
export function LocationSelect(props: {
	id: string
	value: string | null
	onChange: (id: string | null) => void
	noneLabel: string
	/** Leave this location and its subtree out (moving a location). */
	excludeSubtreeOf?: string
	describedBy?: string
	disabled?: boolean
	class?: string
}) {
	const q = useQuery(() => locationsQuery())
	// Not even the first load may suspend: the field also opens in dialogs.
	const tree = steadyData({
		get data() {
			return q.isPending ? undefined : q.data
		},
	})
	const options = createMemo(() => locationOptions(tree() ?? [], props.excludeSubtreeOf))
	return (
		<Combobox
			id={props.id}
			class={props.class}
			value={props.value ?? ''}
			options={options()}
			emptyLabel={props.noneLabel}
			describedBy={props.describedBy}
			disabled={props.disabled}
			onChange={(v) => props.onChange(v || null)}
		/>
	)
}

export function LocationPicker(props: {
	id?: string
	compact?: boolean
	value: Placement
	onChange: (p: Placement) => void
	/** The item being placed (it cannot go into itself). */
	excludeItemId?: string
	/** Name of the current container, if it came from the server. */
	containerName?: string
	disabled?: boolean
}) {
	const base = props.id ?? createUniqueId()
	const mode = () => (props.value.containerItemId !== null ? 'container' : 'location')
	const search = (q: string) =>
		props.excludeItemId
			? rpc.search.pick({ q, excludeId: props.excludeItemId })
			: searchVisibleItems(q)
	return (
		<div class="stack gap-3">
			<div class="stack">
				<span id={`${base}-mode-label`} class="label-text">
					{m.item_place_legend()}
				</span>
				<SegmentedControl
					name={`${base}-mode`}
					labelledBy={`${base}-mode-label`}
					class="self-start"
					options={[
						{
							value: 'location',
							label: props.compact
								? m.item_field_location()
								: m.item_place_in_location(),
						},
						{
							value: 'container',
							label: props.compact
								? m.item_field_container()
								: m.item_place_in_container(),
						},
					]}
					value={mode()}
					disabled={props.disabled}
					onChange={(next) =>
						props.onChange({
							locationId: null,
							containerItemId: next === 'container' ? '' : null,
						})
					}
				/>
			</div>
			<Show
				when={props.value.containerItemId !== null}
				fallback={
					<div class="stack">
						<label for={`${base}-loc`} class="label-text">
							{m.item_field_location()}
						</label>
						<LocationSelect
							id={`${base}-loc`}
							value={props.value.locationId}
							onChange={(locationId) =>
								props.onChange({ locationId, containerItemId: null })
							}
							noneLabel={m.item_no_location()}
							disabled={props.disabled}
						/>
					</div>
				}
			>
				<div class="stack">
					<label for={`${base}-container`} class="label-text">
						{m.item_field_container()}
					</label>
					<ItemPicker
						id={`${base}-container`}
						label={m.item_field_container()}
						value={props.value.containerItemId || undefined}
						onChange={(v) =>
							props.onChange({
								locationId: null,
								containerItemId: typeof v === 'string' ? v : '',
							})
						}
						search={search}
						itemName={(id) =>
							id === props.value.containerItemId ? props.containerName : undefined
						}
						disabled={props.disabled}
					/>
				</div>
			</Show>
		</div>
	)
}
