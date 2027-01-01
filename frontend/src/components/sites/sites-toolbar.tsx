// The head of the map and of the list of entries, the same on both: title, search,
// filters and "new", then the number of entries and the active filters.
import { Link } from '@tanstack/solid-router'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { SITE_ACCESS, SITE_CHECKS, SITE_CONDITIONS } from 'shared/src/sites/constants'
import { children, createEffect, createMemo, createSignal, For, type JSX, on, Show } from 'solid-js'
import { Button, buttonVariants } from '~/components/ui/button'
import { Combobox, MultiCombobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon, type IconName, iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteCheckLabel,
	siteConditionLabel,
} from '~/lib/sites/labels'
import {
	isNarrowed,
	NO_FILTERS,
	parseRadius,
	SITE_KINDS,
	type SiteFilterSearch,
	type SiteKind,
} from '~/lib/sites/list-search'
import { createSearchText } from '~/lib/sites/search-text'
import { isPin, type MapEntry } from './map-text'
import { type Coordinates, searchedCoordinates } from './position-parse'
import { SiteFilterPresets } from './site-filter-presets'

type FilterKey = Exclude<keyof SiteFilterSearch, 'q' | 'near' | 'radius'>
type Filter = {
	key: FilterKey
	label: () => string
	options: () => { value: string; label: string; icon?: ReturnType<typeof iconOf> }[]
}

const kindLabel = (kind: SiteKind) => (kind === 'pin' ? m.mappin_kind() : siteCategoryLabel(kind))
const kindIcon = (kind: SiteKind): IconName =>
	kind === 'pin' ? 'map-pin' : SITE_CATEGORY_ICONS[kind]

const FILTERS: Filter[] = [
	{
		key: 'cat',
		label: m.siteform_category,
		options: () =>
			SITE_KINDS.map((k) => ({ value: k, label: kindLabel(k), icon: iconOf(kindIcon(k)) })),
	},
	{
		key: 'access',
		label: m.site_access,
		options: () => SITE_ACCESS.map((a) => ({ value: a, label: siteAccessLabel(a) })),
	},
	{
		key: 'cond',
		label: m.site_condition,
		options: () => SITE_CONDITIONS.map((c) => ({ value: c, label: siteConditionLabel(c) })),
	},
	{
		key: 'check',
		label: m.site_check,
		options: () => SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) })),
	},
]

const radiusText = (km: number) => formatNumber(km, 6)

/** Applies a valid number of km; German decimals. */
function RadiusRow(props: {
	radius: number | undefined
	/** Reopening drops what wasn't applied. */
	open: boolean
	onChange: (radius: number) => void
}) {
	const [text, setText] = createSignal('')
	const [invalid, setInvalid] = createSignal(false)
	createEffect(
		on([() => props.radius, () => props.open], ([radius]) => {
			setText(radius === undefined ? '' : radiusText(radius))
			setInvalid(false)
		}),
	)
	const apply = () => {
		const radius = parseRadius(parseDecimalDe(text()))
		setInvalid(radius === undefined)
		if (radius !== undefined) props.onChange(radius)
	}
	return (
		<FormRow
			id="sitefilter-radius"
			label={m.sites_near_radius()}
			error={invalid() ? m.sites_near_radius_invalid() : undefined}
		>
			{(a) => (
				<Input
					{...a}
					inputmode="decimal"
					autocomplete="off"
					value={text()}
					disabled={props.radius === undefined}
					onInput={(e) => setText(e.currentTarget.value)}
					onChange={apply}
				/>
			)}
		</FormRow>
	)
}

export function SitesToolbar(props: {
	title: string
	search: SiteFilterSearch
	onChange: (patch: SiteFilterSearch) => void
	/** Coordinates were searched for; without this they are searched like any text. */
	onCoordinates?: (at: Coordinates) => void
	/** All sites and pins, to pick the reference of the radius from. */
	entries: readonly MapEntry[]
	/** The entry of `near`. */
	reference: MapEntry | undefined
	referenceMissing: boolean
	/** Opens the filters with the reference picker focused. */
	pickReference?: boolean
	/** The filters opened by `pickReference` were closed. */
	onPickClose?: () => void
	/** The number of entries shown. */
	count: number
	canAdd: boolean
	/** Beside the count, which otherwise only shows while something is filtered. */
	children?: JSX.Element
}) {
	const extra = children(() => props.children)
	const [opened, setOpened] = createSignal(false)
	const open = () => opened() || !!props.pickReference
	const close = () => {
		setOpened(false)
		props.onPickClose?.()
	}
	createEffect(() => {
		// After the dialog has focused its first field.
		if (props.pickReference)
			requestAnimationFrame(() => document.getElementById('sitefilter-near')?.focus())
	})
	const referenceOptions = createMemo(() =>
		[...props.entries]
			.sort((a, b) => a.name.localeCompare(b.name, 'de'))
			.map((e) => ({
				value: e.id,
				label: e.name,
				icon: iconOf(isPin(e) ? e.icon : SITE_CATEGORY_ICONS[e.category]),
			})),
	)
	const clearReference = () => props.onChange({ near: undefined, radius: undefined })
	const coordinates = (text: string | undefined) =>
		props.onCoordinates && text ? searchedCoordinates(text) : undefined
	const box = createSearchText(
		() => props.search.q,
		(q) => {
			const at = coordinates(q)
			if (at) props.onCoordinates?.(at)
			else props.onChange({ q })
		},
		(text) => !!coordinates(text),
	)
	const picked = (key: FilterKey): readonly string[] => props.search[key] ?? []
	// The options offer only known values.
	const pick = (key: FilterKey, values: readonly string[]) =>
		props.onChange({ [key]: values.length ? [...values] : undefined } as SiteFilterSearch)
	const nearLabel = () => {
		const { radius } = props.search
		if (props.referenceMissing) return m.sites_near_chip_missing()
		return props.reference && radius !== undefined
			? m.sites_near_chip({ radius: radiusText(radius), name: props.reference.name })
			: undefined
	}
	const chips = createMemo(() => {
		const list = FILTERS.flatMap(({ key, options }) =>
			options()
				.filter((o) => picked(key).includes(o.value))
				.map((o) => ({
					label: o.label,
					remove: () =>
						pick(
							key,
							picked(key).filter((v) => v !== o.value),
						),
				})),
		)
		const near = nearLabel()
		if (near) list.push({ label: near, remove: clearReference })
		return list
	})
	const filterLabel = () =>
		chips().length
			? m.items_filter_button_count({ count: chips().length })
			: m.items_filter_button()

	return (
		<div class="sitebar stack">
			<div class="row">
				<h1 class="page-title sitebar-title">{props.title}</h1>
				<form
					class="grow sitebar-search"
					onSubmit={(e) => {
						e.preventDefault()
						box.apply()
					}}
				>
					<SearchBar
						class="full-width"
						ariaLabel={m.mappage_search()}
						placeholder={
							props.onCoordinates
								? m.mappage_search_placeholder()
								: m.common_search_placeholder()
						}
						value={box.text()}
						onInput={box.input}
					/>
				</form>
				<Button
					variant="outline"
					aria-haspopup="dialog"
					aria-label={filterLabel()}
					title={filterLabel()}
					onClick={() => setOpened(true)}
				>
					<Icon name="filter" size={18} />
					{/* Phones need the room for the search. */}
					<span class="wide-only">{m.items_filter_button()}</span>
					<Show when={chips().length}>
						<span>({chips().length})</span>
					</Show>
				</Button>
				<Show when={props.canAdd}>
					<Link
						to="/map/new"
						class={buttonVariants()}
						aria-label={m.nav_map_add()}
						title={m.nav_map_add()}
					>
						<Icon name="plus" size={18} />{' '}
						<span class="wide-only">{m.mappage_new()}</span>
					</Link>
				</Show>
			</div>
			<Show when={extra() || isNarrowed(props.search)}>
				<div class="cluster">
					<span class="fine-print" role="status">
						{props.count === 1
							? m.mappage_count_one()
							: m.mappage_count({ count: props.count })}
					</span>
					<Show when={chips().length}>
						<ul class="cluster" aria-label={m.items_filter_active()}>
							<For each={chips()}>
								{(chip) => (
									<li class="chip-item">
										<Pill
											variant="neutral"
											title={chip.label}
											onRemove={chip.remove}
										>
											{chip.label}
										</Pill>
									</li>
								)}
							</For>
						</ul>
					</Show>
					<div class="push-right">{extra()}</div>
				</div>
			</Show>

			<Modal
				open={open()}
				onClose={close}
				title={m.items_filter_title()}
				footer={
					<>
						<Show when={chips().length}>
							<Button
								variant="outline"
								onClick={() => props.onChange({ ...NO_FILTERS, q: props.search.q })}
							>
								{m.items_filter_reset()}
							</Button>
						</Show>
						<Button onClick={close}>
							{m.items_filter_show({ count: formatNumber(props.count) })}
						</Button>
					</>
				}
			>
				<SiteFilterPresets search={props.search} onChange={props.onChange}>
					<For each={FILTERS}>
						{(filter) => (
							<FormRow id={`sitefilter-${filter.key}`} label={filter.label()}>
								{(a) => (
									<MultiCombobox
										id={a.id}
										placeholder={m.items_filter_any()}
										options={filter.options()}
										values={[...picked(filter.key)]}
										onChange={(values) => pick(filter.key, values)}
									/>
								)}
							</FormRow>
						)}
					</For>
					<FormRow id="sitefilter-near" label={m.sites_near()}>
						{(a) => (
							<Combobox
								id={a.id}
								emptyLabel={m.items_filter_any()}
								placeholder={
									props.referenceMissing
										? m.sites_near_missing()
										: m.items_filter_any()
								}
								options={referenceOptions()}
								value={props.search.near ?? ''}
								onChange={(near) =>
									near ? props.onChange({ near }) : clearReference()
								}
							/>
						)}
					</FormRow>
					<RadiusRow
						radius={props.search.radius}
						open={open()}
						onChange={(radius) => props.onChange({ radius })}
					/>
				</SiteFilterPresets>
			</Modal>
		</div>
	)
}
