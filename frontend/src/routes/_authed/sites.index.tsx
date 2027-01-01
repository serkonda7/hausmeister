// All visible sites and the family's pins as a table. Filters, search and sorting
// live in the URL, named as on /map.
import type {
	DataTableColumn,
	DataTableSort,
	FilterTableFilter,
	FilterTableValues,
} from '@serkonda7/solid-components'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { formatDate, formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, Show } from 'solid-js'
import { createEntryList } from '~/components/sites/entry-list'
import { entryOptions, FILTERS } from '~/components/sites/filters'
import { distanceText, entryKind, isPin, type MapEntry } from '~/components/sites/map-text'
import { EntryLink, EntryMapLink } from '~/components/sites/site-row'
import { buttonVariants } from '~/components/ui/button'
import { FilterTable } from '~/components/ui/filter-table'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { mapPinsQuery } from '~/lib/map-pins/queries'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery, useSavedFilters } from '~/lib/saved-filters'
import { siteAccessLabel, siteConditionLabel } from '~/lib/sites/labels'
import {
	DEFAULT_RADIUS_KM,
	defaultDir,
	parseSiteListSearch,
	patchSiteSearch,
	type SiteListSearch,
} from '~/lib/sites/list-search'
import { sitesQuery } from '~/lib/sites/queries'
import {
	fromTableValues,
	isInvalidRadius,
	savedTableFilters,
	toTableValues,
} from '~/lib/sites/table-filters'
import { persistedTableColumns } from '~/lib/table-columns'
import { persistedTableWidths } from '~/lib/table-widths'

export const Route = createFileRoute('/_authed/sites/')({
	validateSearch: (raw: Record<string, unknown>): SiteListSearch => parseSiteListSearch(raw),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context }) => {
		const qc = context.queryClient
		void qc.prefetchQuery(savedFiltersQuery('sites'))
		await Promise.all([qc.ensureQueryData(sitesQuery()), qc.ensureQueryData(mapPinsQuery())])
	},
	head: () => ({ meta: [{ title: `${m.nav_sites()} · ${m.area_spurnase()}` }] }),
	component: SitesPage,
})

function SitesPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/sites/' })
	const list = createEntryList(search)
	const writer = () => can(ctx().user, 'map.write')

	const go = (patch: Partial<SiteListSearch>) =>
		navigate({
			search: ((prev: SiteListSearch) => patchSiteSearch(prev, patch)) as never,
			replace: true,
			resetScroll: false,
		})

	const filterValues = createMemo(() => toTableValues(search()))
	const setFilterValues = (values: FilterTableValues) => void go(fromTableValues(values))
	const savedFilters = savedTableFilters(useSavedFilters('sites'))

	const references = createMemo(() => {
		const options = entryOptions(list.all())
		const { near } = search()
		return near && list.referenceMissing()
			? [{ value: near, label: m.sites_near_missing() }, ...options]
			: options
	})
	const filters: FilterTableFilter<MapEntry>[] = [
		...FILTERS.map(({ key, label, options }) => ({
			key,
			label: label(),
			type: 'select' as const,
			exclude: false,
			options: options(),
		})),
		{
			key: 'near',
			label: m.sites_near(),
			type: 'select',
			multiple: false,
			get options() {
				return references()
			},
			// Taking the applied reference away takes its radius along.
			validate: (near, { radius }) =>
				near || !radius || (search().near && radius === filterValues().radius)
					? undefined
					: m.sites_near_needed(),
		},
		{
			key: 'radius',
			label: m.sites_near_radius(),
			type: 'text',
			inputMode: 'decimal',
			placeholder: formatNumber(DEFAULT_RADIUS_KM),
			validate: (radius) =>
				isInvalidRadius(radius) ? m.sites_near_radius_invalid() : undefined,
		},
	]

	const sortKey = () => search().sort ?? 'name'
	const sortDirection = () => search().dir ?? defaultDir(search().sort)
	/** Another column starts in its usual direction; the same one turns around. */
	function setSort(next: DataTableSort | undefined) {
		const key = next?.key ?? sortKey()
		const sort = key === 'name' ? undefined : (key as SiteListSearch['sort'])
		const turned = sortDirection() === 'asc' ? 'desc' : 'asc'
		void go({
			sort,
			dir: key === sortKey() && turned !== defaultDir(sort) ? turned : undefined,
		})
	}

	const allColumns: DataTableColumn<MapEntry>[] = [
		{
			key: 'name',
			label: m.mappage_sort_name(),
			sortable: true,
			toggleable: false,
			class: 'sites-col-name',
			getValue: (e) => <EntryLink entry={e} distance={list.distance(e)} search={search()} />,
		},
		{
			key: 'summary',
			label: m.sites_description(),
			sortable: true,
			class: 'sites-col-summary',
			getValue: (e) =>
				!isPin(e) && e.summary ? (
					<span class="sitelist-summary break" title={e.summary}>
						{e.summary}
					</span>
				) : (
					<None />
				),
		},
		{
			key: 'category',
			label: m.siteform_category(),
			sortable: true,
			class: 'sites-col-detail',
			getValue: entryKind,
		},
		{
			key: 'condition',
			label: m.site_condition(),
			sortable: true,
			class: 'sites-col-detail',
			getValue: (e) => <Condition entry={e} />,
		},
		{
			key: 'access',
			label: m.site_access(),
			sortable: true,
			defaultVisible: false,
			class: 'sites-col-detail',
			getValue: (e) => (!isPin(e) && e.access ? siteAccessLabel(e.access) : <None />),
		},
		{
			key: 'distance',
			label: m.mappage_distance(),
			sortable: true,
			class: 'sites-col-detail',
			getValue: (e) => distanceText(list.distance(e) ?? 0),
		},
		{
			key: 'updated',
			label: m.mappage_sort_updated(),
			sortable: true,
			class: 'sites-col-detail',
			getValue: (e) => formatDate(e.updatedAt),
		},
	]
	const hasReference = createMemo(() => !!list.reference())
	const columns = createMemo(() =>
		hasReference() ? allColumns : allColumns.filter((c) => c.key !== 'distance'),
	)
	const columnSetup = persistedTableColumns('sites', allColumns, columns)

	return (
		<div class="stack gap-4">
			<PageHeader title={m.nav_sites()}>
				<Show when={writer()}>
					<Link to="/map/new" class={buttonVariants()}>
						<Icon name="plus" size={18} /> {m.mappage_new()}
					</Link>
				</Show>
			</PageHeader>
			<QueryStatus
				pending={list.loading()}
				error={list.error() ? actionErrorText(list.error()) : undefined}
				empty={
					list.all().length
						? undefined
						: writer()
							? m.mappage_empty()
							: m.mappage_empty_guest()
				}
			/>
			<Show when={list.all().length}>
				<FilterTable
					class="admin-table sites-table"
					filters={filters}
					filterValues={filterValues}
					onFilterValuesChange={setFilterValues}
					{...savedFilters}
					manualFiltering
					// "Nothing found" only once the server has answered, too.
					emptyContent={list.searching() ? m.common_loading() : m.mappage_no_results()}
					rows={list.shown}
					columns={columns()}
					{...columnSetup}
					{...persistedTableWidths('sites')}
					getRowId={(e) => e.id}
					sortKey={sortKey}
					sortDirection={sortDirection}
					onSortChange={setSort}
					actionsLabel={m.item_actions()}
					rowActions={(e) => <EntryMapLink entry={e} search={search()} />}
				/>
			</Show>
		</div>
	)
}

const None = () => <span class="muted">–</span>

/** "Ruine · Unbestätigt" */
function Condition(props: { entry: MapEntry }) {
	const text = () => {
		const e = props.entry
		if (isPin(e)) return ''
		return [
			e.condition && siteConditionLabel(e.condition),
			e.unconfirmed && m.site_unconfirmed(),
		]
			.filter(Boolean)
			.join(' · ')
	}
	return (
		<Show when={text()} fallback={<None />}>
			{text()}
		</Show>
	)
}
