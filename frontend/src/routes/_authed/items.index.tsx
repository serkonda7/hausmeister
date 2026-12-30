// The items list: search, filters, sort, grid/list, keyset paging. All of it
// lives in the URL (frontend/src/lib/items/list-search.ts) so views can be bookmarked.

import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/solid-router'
import { ITEM_SORTS, type ItemSort } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js'
import { ItemResults } from '~/components/items/item-card'
import { ItemFilterPresets } from '~/components/items/item-filter-presets'
import { ActiveFilterChips, ItemFilterSheet } from '~/components/items/item-filters'
import { createSiteMatches, SiteMatchCount, SiteMatches } from '~/components/sites/search-matches'
import { buttonVariants } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { Icon, iconOf } from '~/components/ui/icons'
import { SearchBar } from '~/components/ui/search-bar'
import {
	activeFilterCount,
	defaultSort,
	type ItemsSearch,
	type ItemView,
	parseItemsSearch,
	patchSearch,
	toSearchFilters,
	toSearchInput,
} from '~/lib/items/list-search'
import { itemFacetsQuery, itemListQuery } from '~/lib/items/queries'
import { savedFiltersQuery } from '~/lib/saved-filters'
import { siteSearchQuery, sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/items/')({
	validateSearch: (raw: Record<string, unknown>): ItemsSearch => parseItemsSearch(raw),
	loaderDeps: ({ search }) => ({ search }),
	loader: async ({ context, deps }) => {
		const { view: _v, ...s } = deps.search
		void context.queryClient.prefetchQuery(savedFiltersQuery('items'))
		// Not awaited: started with the items, so both usually show at once.
		if (s.q && can(context.user, 'map.read')) {
			void context.queryClient.prefetchQuery(sitesQuery())
			void context.queryClient.prefetchQuery(siteSearchQuery(s.q))
		}
		await Promise.all([
			context.queryClient.ensureInfiniteQueryData(itemListQuery(toSearchInput(s))),
			context.queryClient.ensureQueryData(itemFacetsQuery(toSearchFilters(s))),
		])
	},
	head: () => ({ meta: [{ title: `${m.nav_items()} · ${m.app_name()}` }] }),
	component: ItemsPage,
})

const SORT_LABEL: Record<ItemSort, () => string> = {
	relevance: m.items_sort_relevance,
	name_asc: m.items_sort_name_asc,
	name_desc: m.items_sort_name_desc,
	updated_desc: m.items_sort_updated_desc,
	updated_asc: m.items_sort_updated_asc,
	created_desc: m.items_sort_created_desc,
	created_asc: m.items_sort_created_asc,
	price_asc: m.items_sort_price_asc,
	price_desc: m.items_sort_price_desc,
}

const VIEW_KEY = 'hm.itemsView'

function savedView(): ItemView {
	try {
		const value = localStorage.getItem(VIEW_KEY)
		return value === 'grid' ? 'grid' : 'list'
	} catch {
		return 'list'
	}
}

function ItemsPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/items/' })
	const facets = useQuery(() => itemFacetsQuery(toSearchFilters(search())))
	const [total, setTotal] = createSignal<number>()
	const [preferredView, setPreferredView] = createSignal<ItemView>(savedView())
	const canAdd = () => can(ctx().user, 'items.write')
	/** Otherwise there is only what others share with the user. */
	const seesHousehold = () => can(ctx().user, 'items.read')

	const go = (next: ItemsSearch, replace = false) =>
		navigate({ search: next as never, replace, resetScroll: false })

	// Search box: typed text goes to the URL after a short pause (replace, so
	// back does not step through every keystroke); Enter applies at once.
	const [text, setText] = createSignal(search().q ?? '')
	createEffect(
		on(
			() => search().q,
			(q) => setText(q ?? ''),
			{ defer: true },
		),
	)
	let timer: ReturnType<typeof setTimeout> | undefined
	onCleanup(() => clearTimeout(timer))
	const applyText = (replace: boolean) => {
		clearTimeout(timer)
		const q = text().trim()
		if (q === (search().q ?? '')) return
		const s = patchSearch(search(), { q: q || undefined })
		if (s.sort === 'relevance' && !q) s.sort = undefined
		void go(s, replace)
	}

	const sorts = () =>
		ITEM_SORTS.filter(
			(s) =>
				(s !== 'relevance' || !!search().q) &&
				(!s.startsWith('price_') || facets.data?.priceAvailable || search().sort === s),
		)
	const sort = () => search().sort ?? defaultSort(search())
	const view = () => search().view ?? preferredView()
	const changeView = (value: ItemView) => {
		setPreferredView(value)
		try {
			localStorage.setItem(VIEW_KEY, value)
		} catch {
			// The view still works for this visit if storage is unavailable.
		}
		void go(patchSearch(search(), { view: value }), true)
	}
	const filtered = () => !!search().q || activeFilterCount(search()) > 0
	const places = createSiteMatches(() => (can(ctx().user, 'map.read') ? (search().q ?? '') : ''))

	return (
		// `stack` caps its column at the viewport: the sort select's intrinsic
		// width would otherwise widen the whole page on a phone.
		<div class="stack gap-3 items-index">
			<div class="stack">
				<div class="row">
					<h1 class="page-title sitebar-title">{m.nav_items()}</h1>
					<form
						class="grow"
						onSubmit={(e) => {
							e.preventDefault()
							applyText(false)
						}}
					>
						<SearchBar
							class="full-width"
							ariaLabel={m.items_search_label()}
							placeholder={m.items_search_placeholder()}
							value={text()}
							onInput={(v) => {
								setText(v)
								clearTimeout(timer)
								timer = setTimeout(() => applyText(true), 350)
							}}
						/>
					</form>
					<ItemFilterSheet
						search={search()}
						facets={facets.data}
						onChange={(s) => void go(s, true)}
						showOwnership={seesHousehold()}
						total={total()}
					/>
					<Show when={canAdd()}>
						<Link
							to="/items/new"
							search={{ type: search().type, loc: search().loc }}
							aria-label={m.nav_add_item()}
							title={m.nav_add_item()}
							class={buttonVariants()}
						>
							<Icon name="plus" size={18} />{' '}
							<span class="wide-only">{m.common_add()}</span>
						</Link>
					</Show>
				</div>
				<div class="cluster">
					<ItemFilterPresets search={search()} onChange={(s) => void go(s, true)} />
					<Combobox
						id="items-sort"
						class="items-sort"
						ariaLabel={m.items_sort_label()}
						value={sort()}
						options={sorts().map((s) => ({ value: s, label: SORT_LABEL[s]() }))}
						onChange={(v) =>
							v && void go(patchSearch(search(), { sort: v as ItemSort }), true)
						}
					/>
					<SegmentedControl
						class="push-right no-shrink"
						ariaLabel={m.items_view_label()}
						options={[
							{
								value: 'grid',
								label: m.items_view_grid(),
								icon: iconOf('layout-grid'),
								iconOnly: true,
							},
							{
								value: 'list',
								label: m.items_view_list(),
								icon: iconOf('list'),
								iconOnly: true,
							},
						]}
						value={view()}
						onChange={changeView}
					/>
				</div>
			</div>

			<ActiveFilterChips
				search={search()}
				facets={facets.data}
				onChange={(s) => void go(s, true)}
				showOwnership={seesHousehold()}
			/>

			<ItemResults
				input={toSearchInput(search())}
				view={view()}
				label={m.items_results()}
				showCount
				selectable
				onTotal={setTotal}
				// The entries follow the items, so a late answer moves no card. The
				// count line says at once that there are some.
				countExtra={<SiteMatchCount sites={places()} q={search().q ?? ''} />}
				after={<SiteMatches sites={places()} q={search().q ?? ''} />}
				empty={
					<div class="empty-state stack">
						<Show
							when={filtered()}
							fallback={
								<>
									<p class="medium">
										{seesHousehold() ? m.items_empty() : m.items_empty_guest()}
									</p>
									<Show when={canAdd()}>
										<Link
											to="/items/new"
											class={buttonVariants({ variant: 'default' })}
										>
											<Icon name="plus" size={18} /> {m.nav_add_item()}
										</Link>
									</Show>
								</>
							}
						>
							<p class="medium">
								{places().length
									? m.items_no_results_items()
									: m.items_no_results()}
							</p>
							<Show when={activeFilterCount(search()) > 0}>
								<button
									type="button"
									class={buttonVariants({ variant: 'outline' })}
									onClick={() => void go({ q: search().q })}
								>
									{m.items_filter_reset()}
								</button>
							</Show>
						</Show>
					</div>
				}
			/>
		</div>
	)
}
