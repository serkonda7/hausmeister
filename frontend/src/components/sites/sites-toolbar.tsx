// The head of the map: title, search,
// filters and "new", then the number of entries and the active filters.
import {
	createFilters,
	FilterDialog,
	type FilterOptions,
	FilterPills,
	FilterSearch,
} from '@serkonda7/solid-components'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, mergeProps, Show } from 'solid-js'
import { buttonVariants } from '~/components/ui/button'
import { FILTER_LABELS } from '~/components/ui/filter-labels'
import { Icon } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { focusSearchOnMount } from '~/components/ui/search-bar'
import { useSavedFilters } from '~/lib/saved-filters'
import { isNarrowed, type SiteFilterSearch } from '~/lib/sites/list-search'
import { fromTableValues, savedSiteFilters, toTableValues } from '~/lib/sites/table-filters'
import type { createEntryList } from './entry-list'
import { createSiteFilters } from './filters'
import type { MapEntry } from './map-text'
import { type Coordinates, searchedCoordinates } from './position-parse'

const LABELS = { ...FILTER_LABELS, quickSearch: m.mappage_search_placeholder() }

export function SitesToolbar(props: {
	title: string
	search: SiteFilterSearch
	/** Gets every filter, set or not. */
	onChange: (next: SiteFilterSearch) => void
	/** Coordinates were searched for. */
	onCoordinates: (at: Coordinates) => void
	list: ReturnType<typeof createEntryList>
	canAdd: boolean
}) {
	let searchInput: HTMLInputElement | undefined
	const count = () => props.list.shown().length
	const saved = useSavedFilters('sites')
	// `mergeProps`, not a spread: the saved filters arrive later.
	const options = mergeProps(savedSiteFilters(saved), {
		filters: createSiteFilters(props.list, () => props.search),
		mode: 'live',
		manualFiltering: true,
		labels: LABELS,
		values: createMemo(() => toTableValues(props.search)),
		onValuesChange: (values) => props.onChange(fromTableValues(values)),
		onSearchCommit: (text) => {
			const at = searchedCoordinates(text)
			if (at) props.onCoordinates(at)
			return !!at
		},
	} satisfies FilterOptions<MapEntry>)
	const state = createFilters<MapEntry>(options)
	focusSearchOnMount(() => searchInput)

	return (
		<div class="sitebar stack">
			<div class="row">
				<h1 class="page-title sitebar-title">{props.title}</h1>
				<div class="grow sitebar-search">
					<FilterSearch state={state} ref={(input) => (searchInput = input)} />
				</div>
				{/* Phones need the room for the search. */}
				<FilterDialog state={state} resultCount={count} iconOnlyOnNarrow />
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
			<QueryStatus pending={false} error={saved.loadError()} />
			<Show when={isNarrowed(props.search)}>
				<div class="cluster">
					<span class="fine-print" role="status">
						{count() === 1
							? m.mappage_count_one()
							: m.mappage_count({ count: count() })}
					</span>
					<FilterPills state={state} />
				</div>
			</Show>
		</div>
	)
}
