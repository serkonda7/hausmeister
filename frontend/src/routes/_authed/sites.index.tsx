// All visible sites and the family's pins as a list. Filters, search and sorting
// live in the URL, named as on /map.
import { SegmentedControl } from '@serkonda7/solid-components'
import { createFileRoute, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, Show } from 'solid-js'
import { createEntryList } from '~/components/sites/entry-list'
import { SiteRows } from '~/components/sites/site-row'
import { SitesToolbar } from '~/components/sites/sites-toolbar'
import { Button } from '~/components/ui/button'
import { QueryStatus } from '~/components/ui/query-status'
import { mapPinsQuery } from '~/lib/map-pins/queries'
import { actionErrorText } from '~/lib/run-action'
import { savedFiltersQuery } from '~/lib/saved-filters'
import {
	NO_FILTERS,
	parseSiteListSearch,
	patchSiteSearch,
	type SiteListSearch,
} from '~/lib/sites/list-search'
import { sitesQuery } from '~/lib/sites/queries'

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
	const { shown } = list
	/** "Nähe" was chosen without a reference: the filters ask for one. */
	const [picking, setPicking] = createSignal(false)
	const writer = () => can(ctx().user, 'map.write')

	const go = (patch: Partial<SiteListSearch>) =>
		navigate({
			search: ((prev: SiteListSearch) => patchSiteSearch(prev, patch)) as never,
			replace: true,
			resetScroll: false,
		})

	return (
		<div class="stack">
			<SitesToolbar
				title={m.nav_sites()}
				search={search()}
				onChange={(patch) =>
					void go(picking() && patch.near ? { ...patch, sort: 'distance' } : patch)
				}
				entries={list.all()}
				reference={list.reference()}
				referenceMissing={list.referenceMissing()}
				pickReference={picking()}
				onPickClose={() => setPicking(false)}
				count={shown().length}
				canAdd={writer()}
			>
				<SegmentedControl
					ariaLabel={m.mappage_sort()}
					options={[
						{ value: 'name', label: m.mappage_sort_name() },
						{ value: 'distance', label: m.mappage_sort_distance() },
						{ value: 'updated', label: m.mappage_sort_updated() },
					]}
					value={search().sort ?? 'name'}
					onChange={(v) => {
						if (v === 'distance' && !list.reference()) setPicking(true)
						else
							void go({
								sort: v === 'name' ? undefined : (v as SiteListSearch['sort']),
							})
					}}
				/>
			</SitesToolbar>

			{/* "Nothing found" only once the server has answered, too. */}
			<QueryStatus
				pending={list.loading() || (!shown().length && list.searching())}
				error={list.error() ? actionErrorText(list.error()) : undefined}
				empty={
					!list.all().length
						? writer()
							? m.mappage_empty()
							: m.mappage_empty_guest()
						: !shown().length
							? m.mappage_no_results()
							: undefined
				}
			/>
			<Show when={list.all().length && !shown().length && !list.searching()}>
				<div>
					<Button variant="outline" onClick={() => void go(NO_FILTERS)}>
						{m.mappage_reset()}
					</Button>
				</div>
			</Show>

			<Show when={shown().length}>
				<SiteRows
					entries={shown()}
					label={m.mappage_entries()}
					distance={list.distance}
					search={search()}
				/>
			</Show>
		</div>
	)
}
