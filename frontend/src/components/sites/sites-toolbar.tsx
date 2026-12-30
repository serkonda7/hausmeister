// The head of the map and of the list of entries, the same on both: title, search,
// filters and "new", then the number of entries and the active filters.
import { Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { SITE_ACCESS, SITE_CHECKS, SITE_CONDITIONS } from 'shared/src/sites/constants'
import { children, createMemo, createSignal, For, type JSX, Show } from 'solid-js'
import { Button, buttonVariants } from '~/components/ui/button'
import { MultiCombobox } from '~/components/ui/combobox'
import { FormRow } from '~/components/ui/form-row'
import { Icon, type IconName, iconOf } from '~/components/ui/icons'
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
	SITE_KINDS,
	type SiteFilterSearch,
	type SiteKind,
} from '~/lib/sites/list-search'
import { createSearchText } from '~/lib/sites/search-text'

type FilterKey = Exclude<keyof SiteFilterSearch, 'q'>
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

export function SitesToolbar(props: {
	title: string
	search: SiteFilterSearch
	onChange: (patch: SiteFilterSearch) => void
	/** The number of entries shown. */
	count: number
	canAdd: boolean
	/** Beside the count, which otherwise only shows while something is filtered. */
	children?: JSX.Element
}) {
	const extra = children(() => props.children)
	const [open, setOpen] = createSignal(false)
	const box = createSearchText(
		() => props.search.q,
		(q) => props.onChange({ q }),
	)
	const picked = (key: FilterKey): readonly string[] => props.search[key] ?? []
	// The options offer only known values.
	const pick = (key: FilterKey, values: readonly string[]) =>
		props.onChange({ [key]: values.length ? [...values] : undefined } as SiteFilterSearch)
	const chips = createMemo(() =>
		FILTERS.flatMap(({ key, options }) =>
			options()
				.filter((o) => picked(key).includes(o.value))
				.map((o) => ({ key, value: o.value, label: o.label })),
		),
	)

	return (
		<div class="sitebar stack">
			<div class="row">
				<h1 class="page-title sitebar-title">{props.title}</h1>
				<form
					class="grow"
					onSubmit={(e) => {
						e.preventDefault()
						box.apply()
					}}
				>
					<SearchBar
						class="full-width"
						ariaLabel={m.mappage_search()}
						placeholder={m.common_search_placeholder()}
						value={box.text()}
						onInput={box.input}
					/>
				</form>
				<Button variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>
					<Icon name="filter" size={18} />
					{chips().length
						? m.items_filter_button_count({ count: chips().length })
						: m.items_filter_button()}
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
											onRemove={() =>
												pick(
													chip.key,
													picked(chip.key).filter(
														(v) => v !== chip.value,
													),
												)
											}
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
				onClose={() => setOpen(false)}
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
						<Button onClick={() => setOpen(false)}>
							{m.items_filter_show({ count: formatNumber(props.count) })}
						</Button>
					</>
				}
			>
				<div class="stack gap-3 inline-fields">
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
				</div>
			</Modal>
		</div>
	)
}
