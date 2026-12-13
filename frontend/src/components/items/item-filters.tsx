// Filter controls of the items list, driven by rpc.search.facets (counts of
// visible items). Every change goes straight into the URL (ItemsSearch), so
// the panel is just a view of the URL state.

import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { buildTree, type TreeNode } from 'shared/src/item-types/tree'
import type { ItemStatus } from 'shared/src/items/constants'
import type { AttributeFilter } from 'shared/src/items/inputs'
import type { AttributeFacet, SearchFacets } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { inputClass } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { statusLabel } from '~/lib/items/labels'
import {
	activeFilterCount,
	type ItemsSearch,
	ownerToken,
	patchSearch,
	setAttributeFilter,
} from '~/lib/items/list-search'

type Props = {
	search: ItemsSearch
	facets: SearchFacets | undefined
	onChange: (next: ItemsSearch) => void
	/** Guests own nothing: hide "only mine" and owner filters. */
	showOwnership: boolean
}

const toggle = <T,>(list: T[] | undefined, v: T, on: boolean): T[] => {
	const rest = (list ?? []).filter((x) => x !== v)
	return on ? [...rest, v] : rest
}

function Group(props: { title: string; children: JSX.Element }) {
	return (
		<fieldset class="stack gap-1">
			<legend class="subheading">{props.title}</legend>
			{props.children}
		</fieldset>
	)
}

/** The location select's value for "no location, no container". */
const UNPLACED = '__unplaced'

const showEuros = (v: number | undefined) =>
	v === undefined ? '' : formatNumber(v).replace(/\./g, '')

/**
 * A euro range ("von"/"bis"); German decimals ("12,50"). Applies on change.
 * Both bounds are kept locally, so changing "bis" right after "von" (before the
 * URL has caught up) never sends a stale "von".
 */
function PriceFilter(props: {
	min: number | undefined
	max: number | undefined
	onChange: (min: number | undefined, max: number | undefined) => void
}) {
	const [min, setMin] = createSignal(props.min)
	const [max, setMax] = createSignal(props.max)
	createEffect(() => setMin(props.min))
	createEffect(() => setMax(props.max))
	const parse = (raw: string) => {
		if (!raw.trim()) return undefined
		const v = parseDecimalDe(raw)
		return v === null || v < 0 ? undefined : v
	}
	return (
		<fieldset class="stack gap-1">
			<legend class="subheading">{m.items_filter_price()}</legend>
			<div class="grid-2">
				<label class="stack gap-1 small">
					{m.items_filter_min()}
					<input
						id="filter-price-min"
						class={inputClass}
						type="text"
						inputmode="decimal"
						value={showEuros(min())}
						onChange={(e) => {
							setMin(parse(e.currentTarget.value))
							props.onChange(min(), max())
						}}
					/>
				</label>
				<label class="stack gap-1 small">
					{m.items_filter_max()}
					<input
						id="filter-price-max"
						class={inputClass}
						type="text"
						inputmode="decimal"
						value={showEuros(max())}
						onChange={(e) => {
							setMax(parse(e.currentTarget.value))
							props.onChange(min(), max())
						}}
					/>
				</label>
			</div>
		</fieldset>
	)
}

/** Depth-first rows of a facet tree, each with its ancestors' names ("Garage › Regal"). */
function withPaths<T extends { name: string }>(roots: readonly TreeNode<T>[]) {
	const out: (TreeNode<T> & { path: string })[] = []
	const walk = (list: readonly TreeNode<T>[], path: string) => {
		for (const n of list) {
			out.push({ ...n, path })
			walk(n.children, path ? `${path} › ${n.name}` : n.name)
		}
	}
	walk(roots, '')
	return out
}

export function ItemFilterControls(props: Props) {
	const s = () => props.search
	const set = (patch: Partial<ItemsSearch>) => props.onChange(patchSearch(s(), patch))
	const types = createMemo(() => withPaths(buildTree(props.facets?.types ?? [])))
	const locations = createMemo(() => withPaths(buildTree(props.facets?.locations ?? [])))
	const owners = () => props.facets?.owners ?? []
	const statuses = () => props.facets?.statuses ?? []
	const tags = () => props.facets?.tags ?? []

	return (
		<div class="stack gap-3">
			<div class="columns">
				<div class="stack gap-1">
					<label for="filter-type" class="subheading">
						{m.item_field_type()}
					</label>
					<Combobox
						id="filter-type"
						value={s().type ?? ''}
						options={types().map((t) => ({
							value: t.id,
							label: t.name,
							detail: [t.path, formatNumber(t.total)],
						}))}
						emptyLabel={m.items_filter_all_types()}
						onChange={(v) => set({ type: v || undefined })}
					/>
					<p class="fine-print">{m.items_filter_type_hint()}</p>
				</div>
				<Show when={tags().length}>
					<div class="stack gap-1">
						<label for="filter-tags" class="subheading">
							{m.item_field_tags()}
						</label>
						<MultiCombobox
							id="filter-tags"
							describedBy="filter-tags-hint"
							values={s().tag ?? []}
							options={tags().map((t) => ({
								value: t.id,
								label: t.name,
								detail: formatNumber(t.count),
							}))}
							placeholder={m.items_filter_any()}
							onChange={(tag) => set({ tag: tag.length ? tag : undefined })}
						/>
						<p id="filter-tags-hint" class="fine-print">
							{m.items_filter_tags_hint()}
						</p>
					</div>
				</Show>
				<Show when={locations().length || props.facets?.unplacedCount || s().unplaced}>
					<div class="stack gap-1">
						<label for="filter-location" class="subheading">
							{m.item_field_location()}
						</label>
						<Combobox
							id="filter-location"
							value={s().unplaced ? UNPLACED : (s().loc ?? '')}
							options={[
								{
									value: UNPLACED,
									label: m.items_filter_unplaced(),
									detail: ['', formatNumber(props.facets?.unplacedCount ?? 0)],
								},
								...locations().map((l) => ({
									value: l.id,
									label: l.name,
									detail: [l.path, formatNumber(l.total)],
								})),
							]}
							emptyLabel={m.items_filter_all_locations()}
							onChange={(v) =>
								set(
									v === UNPLACED
										? { unplaced: true, loc: undefined }
										: { unplaced: undefined, loc: v || undefined },
								)
							}
						/>
					</div>
				</Show>
				<Show when={props.showOwnership && owners().length}>
					<div class="stack gap-1">
						<label for="filter-owner" class="subheading">
							{m.item_field_owner()}
						</label>
						<MultiCombobox
							id="filter-owner"
							values={s().owner ?? []}
							options={owners().map((o) => ({
								value: ownerToken(o),
								label: o.name,
								detail: formatNumber(o.count),
							}))}
							placeholder={m.items_filter_any()}
							onChange={(owner) => set({ owner: owner.length ? owner : undefined })}
						/>
					</div>
				</Show>
				<Group title={m.item_field_status()}>
					<MultiCombobox
						ariaLabel={m.item_field_status()}
						values={s().status ?? []}
						options={statuses().map((st) => ({
							value: st.status,
							label: statusLabel(st.status),
							detail: formatNumber(st.count),
						}))}
						placeholder={m.items_filter_any()}
						onChange={(status) =>
							set({ status: status.length ? (status as ItemStatus[]) : undefined })
						}
					/>
					<Show when={!s().status?.length}>
						<Checkbox
							class="control-row"
							label={m.items_filter_include_gone()}
							checked={!!s().gone}
							onChange={(on: boolean) => set({ gone: on || undefined })}
						/>
					</Show>
				</Group>

				<Show
					when={
						props.facets?.priceAvailable ||
						s().pmin !== undefined ||
						s().pmax !== undefined
					}
				>
					<PriceFilter
						min={s().pmin}
						max={s().pmax}
						onChange={(pmin, pmax) => set({ pmin, pmax })}
					/>
				</Show>
			</div>
			<div class="cluster">
				<Show when={props.showOwnership}>
					<Checkbox
						class="control-row"
						label={m.items_filter_mine()}
						checked={!!s().mine}
						onChange={(on: boolean) => set({ mine: on || undefined })}
					/>
				</Show>
				<Checkbox
					class="control-row"
					label={m.items_filter_low_stock()}
					checked={!!s().low}
					onChange={(on: boolean) => set({ low: on || undefined })}
				/>
				<Checkbox
					class="control-row"
					label={m.items_filter_upcoming_dates()}
					checked={!!s().upcomingDates}
					onChange={(on: boolean) => set({ upcomingDates: on || undefined })}
				/>
			</div>
			<Show when={props.facets?.attributes?.length}>
				<Group title={m.items_filter_attributes()}>
					<div class="columns gap-3">
						<For each={props.facets?.attributes ?? []}>
							{(f) => (
								<AttributeFilterControl
									facet={f}
									value={s().attr?.find((a) => a.key === f.key)}
									onChange={(a) => props.onChange(setAttributeFilter(s(), a))}
								/>
							)}
						</For>
					</div>
				</Group>
			</Show>
		</div>
	)
}

function AttributeFilterControl(props: {
	facet: AttributeFacet
	value: AttributeFilter | undefined
	onChange: (f: AttributeFilter) => void
}) {
	const f = () => props.facet
	const id = () => `filter-attr-${f().key}`
	const values = () => props.value?.values ?? []
	return (
		<Show
			when={f().values}
			fallback={
				<Show when={f().range}>
					{(r) => (
						<RangeFilter
							facet={f()}
							range={r()}
							value={props.value}
							onChange={props.onChange}
						/>
					)}
				</Show>
			}
		>
			{(vals) => (
				<div class="stack gap-1">
					<label for={id()} class="label-text">
						{f().label}
					</label>
					<MultiCombobox
						id={id()}
						values={values().map(String)}
						options={vals().map((v) => ({
							value: String(v.value),
							label: v.label,
							detail: formatNumber(v.count),
						}))}
						placeholder={m.items_filter_any()}
						onChange={(picked) =>
							props.onChange({
								key: f().key,
								values: vals()
									.filter((v) => picked.includes(String(v.value)))
									.map((v) => v.value),
							})
						}
					/>
				</div>
			)}
		</Show>
	)
}

function RangeFilter(props: {
	facet: AttributeFacet
	range: NonNullable<AttributeFacet['range']>
	value: AttributeFilter | undefined
	onChange: (f: AttributeFilter) => void
}) {
	const isDate = () => props.facet.kind === 'date'
	const show = (v: number | string | undefined) =>
		v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v
	const parse = (s: string): number | string | undefined => {
		if (!s.trim()) return undefined
		if (isDate()) return s
		return parseDecimalDe(s) ?? undefined
	}
	// Kept locally like PriceFilter: a quick second change must not send a stale bound.
	const [cur, setCur] = createSignal({ min: props.value?.min, max: props.value?.max })
	createEffect(() => setCur({ min: props.value?.min, max: props.value?.max }))
	const apply = (which: 'min' | 'max', raw: string) => {
		setCur({ ...cur(), [which]: parse(raw) })
		const next: AttributeFilter = { key: props.facet.key }
		const { min, max } = cur()
		if (min !== undefined) next.min = min
		if (max !== undefined) next.max = max
		props.onChange(next)
	}
	const hint = () =>
		props.range.min !== null && props.range.max !== null
			? m.items_filter_range_hint({ min: show(props.range.min), max: show(props.range.max) })
			: ''
	const base = () => `filter-attr-${props.facet.key}`
	return (
		<fieldset class="stack gap-1">
			<legend class="label-text">
				{props.facet.label}
				<Show when={props.facet.unit}> ({props.facet.unit})</Show>
			</legend>
			<div class="grid-2">
				<label class="stack gap-1 small">
					{m.items_filter_min()}
					<input
						id={`${base()}-min`}
						class={inputClass}
						type={isDate() ? 'date' : 'text'}
						inputmode={isDate() ? undefined : 'decimal'}
						value={show(cur().min)}
						onChange={(e) => apply('min', e.currentTarget.value)}
					/>
				</label>
				<label class="stack gap-1 small">
					{m.items_filter_max()}
					<input
						id={`${base()}-max`}
						class={inputClass}
						type={isDate() ? 'date' : 'text'}
						inputmode={isDate() ? undefined : 'decimal'}
						value={show(cur().max)}
						onChange={(e) => apply('max', e.currentTarget.value)}
					/>
				</label>
			</div>
			<Show when={hint()}>
				<p class="fine-print">{hint()}</p>
			</Show>
		</fieldset>
	)
}

/** The "Filter (n)" button with the controls in a sheet. */
export function ItemFilterSheet(props: Props & { total?: number }) {
	const [open, setOpen] = createSignal(false)
	const n = () => activeFilterCount(props.search)
	return (
		<>
			<Button variant="outline" onClick={() => setOpen(true)} aria-haspopup="dialog">
				{n() ? m.items_filter_button_count({ count: n() }) : m.items_filter_button()}
			</Button>
			<Modal
				open={open()}
				onClose={() => setOpen(false)}
				title={m.items_filter_title()}
				class="filters-modal"
				footer={
					<>
						<Show when={n()}>
							<Button
								variant="outline"
								onClick={() =>
									props.onChange({
										q: props.search.q,
										sort: props.search.sort,
										view: props.search.view,
									})
								}
							>
								{m.items_filter_reset()}
							</Button>
						</Show>
						<Button onClick={() => setOpen(false)}>
							{props.total === undefined
								? m.common_close()
								: m.items_filter_show({ count: formatNumber(props.total) })}
						</Button>
					</>
				}
			>
				<ItemFilterControls {...props} />
			</Modal>
		</>
	)
}

type Chip = { label: string; remove: () => ItemsSearch }

/** Active filters as removable chips (outside the sheet). */
export function ActiveFilterChips(props: Props) {
	const s = () => props.search
	const chips = createMemo(() => {
		const f = props.facets
		const out: Chip[] = []
		if (s().type) {
			const t = f?.types.find((x) => x.id === s().type)
			out.push({
				label: t?.name ?? m.item_field_type(),
				remove: () => patchSearch(s(), { type: undefined }),
			})
		}
		for (const a of s().type ? (s().attr ?? []) : []) {
			const facet = f?.attributes?.find((x) => x.key === a.key)
			const vals = (a.values ?? []).map(
				(v) => facet?.values?.find((x) => x.value === v)?.label ?? String(v),
			)
			const range = [a.min, a.max].some((x) => x !== undefined)
				? `${a.min ?? '…'}–${a.max ?? '…'}`
				: ''
			out.push({
				label: `${facet?.label ?? a.key}: ${[...vals, range].filter(Boolean).join(', ')}`,
				remove: () => setAttributeFilter(s(), { key: a.key }),
			})
		}
		if (s().mine)
			out.push({
				label: m.items_filter_mine(),
				remove: () => patchSearch(s(), { mine: undefined }),
			})
		for (const o of s().owner ?? []) {
			const name = f?.owners.find((x) => ownerToken(x) === o)?.name ?? m.items_owner_unknown()
			out.push({
				label: name,
				remove: () => patchSearch(s(), { owner: toggle(s().owner, o, false) }),
			})
		}
		if (s().unplaced)
			out.push({
				label: m.items_filter_unplaced_chip(),
				remove: () => patchSearch(s(), { unplaced: undefined }),
			})
		if (s().pmin !== undefined || s().pmax !== undefined)
			out.push({
				label: m.items_filter_price_chip({
					range: `${s().pmin !== undefined ? formatNumber(s().pmin!) : '…'}–${
						s().pmax !== undefined ? formatNumber(s().pmax!) : '…'
					} €`,
				}),
				remove: () => patchSearch(s(), { pmin: undefined, pmax: undefined }),
			})
		if (s().loc) {
			const l = f?.locations.find((x) => x.id === s().loc)
			out.push({
				label: l?.name ?? m.item_field_location(),
				remove: () => patchSearch(s(), { loc: undefined }),
			})
		}
		for (const st of s().status ?? [])
			out.push({
				label: statusLabel(st),
				remove: () => patchSearch(s(), { status: toggle(s().status, st, false) }),
			})
		if (s().gone)
			out.push({
				label: m.items_filter_include_gone(),
				remove: () => patchSearch(s(), { gone: undefined }),
			})
		if (s().low)
			out.push({
				label: m.items_filter_low_stock(),
				remove: () => patchSearch(s(), { low: undefined }),
			})
		if (s().upcomingDates)
			out.push({
				label: m.items_filter_upcoming_dates(),
				remove: () => patchSearch(s(), { upcomingDates: undefined }),
			})
		for (const t of s().tag ?? []) {
			const tag = f?.tags.find((x) => x.id === t)
			out.push({
				label: `#${tag?.name ?? '?'}`,
				remove: () => patchSearch(s(), { tag: toggle(s().tag, t, false) }),
			})
		}
		return out
	})
	return (
		<Show when={chips().length}>
			<ul class="cluster" aria-label={m.items_filter_active()}>
				<For each={chips()}>
					{(c: Chip) => (
						<li class="chip-item">
							<Pill
								variant="neutral"
								title={c.label}
								onRemove={() => props.onChange(c.remove())}
							>
								{c.label}
							</Pill>
						</li>
					)}
				</For>
			</ul>
		</Show>
	)
}
