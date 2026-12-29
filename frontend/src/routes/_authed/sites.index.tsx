// All visible sites as a plain list, without the map (and without the family's pins).
// Filters, search and sorting live in the URL, named as on /map.
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { distanceMeters } from 'shared/src/sites/distance'
import type { SiteListRow } from 'shared/src/sites/types'
import { createEffect, createMemo, Show, untrack } from 'solid-js'
import { createDevicePosition } from '~/components/sites/map-position'
import { siteSearchText } from '~/components/sites/map-text'
import { SiteFilters } from '~/components/sites/site-filters'
import { SiteRows } from '~/components/sites/site-row'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { SearchBar } from '~/components/ui/search-bar'
import { actionErrorText } from '~/lib/run-action'
import {
	filterSites,
	NO_FILTERS,
	parseSiteListSearch,
	type SiteListSearch,
} from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { createSearchText } from '~/lib/sites/search-text'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/sites/')({
	validateSearch: (raw: Record<string, unknown>): SiteListSearch => parseSiteListSearch(raw),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(sitesQuery())
	},
	head: () => ({ meta: [{ title: `${m.nav_sites()} · ${m.area_spurnase()}` }] }),
	component: SitesPage,
})

function SitesPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/sites/' })
	const q = useQuery(() => sitesQuery())
	const all = steadyData(q)
	const writer = () => can(ctx().user, 'map.write')
	const device = createDevicePosition()
	const server = createSiteSearch(() => search().q?.trim() ?? '')

	const distance = (site: SiteListRow) => {
		const at = device.position()
		return at ? distanceMeters(at, site) : undefined
	}
	const shown = createMemo(() => {
		// By name, as the server sorted them.
		const list = filterSites(all() ?? [], search(), siteSearchText, server.found())
		if (search().sort === 'updated') {
			return list.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		}
		const at = search().sort === 'distance' ? device.position() : undefined
		return at ? list.sort((a, b) => distanceMeters(at, a) - distanceMeters(at, b)) : list
	})

	const go = (patch: Partial<SiteListSearch>) =>
		navigate({
			search: ((prev: SiteListSearch) => ({ ...prev, ...patch })) as never,
			replace: true,
			resetScroll: false,
		})
	const box = createSearchText(
		() => search().q,
		(q) => void go({ q }),
	)
	const reset = () => {
		box.clear()
		void go(NO_FILTERS)
	}

	// `?sort=distance` from a link or a reload asks for the position, too.
	createEffect(() => {
		if (search().sort === 'distance' && !device.position()) untrack(device.request)
	})

	return (
		<div class="stack gap-4">
			<PageHeader title={m.nav_sites()}>
				<Show when={writer()}>
					<Link to="/map/new" class={buttonVariants()}>
						<Icon name="plus" size={18} /> {m.nav_map_add()}
					</Link>
				</Show>
			</PageHeader>

			<Show when={all()?.length}>
				<div class="stack">
					<form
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
					<div class="sitelist-filters">
						<SiteFilters search={search()} onChange={(patch) => void go(patch)} />
					</div>
					<div class="split">
						<span class="fine-print" role="status">
							{shown().length === 1
								? m.mappage_count_one()
								: m.mappage_count({ count: shown().length })}
						</span>
						<SegmentedControl
							ariaLabel={m.mappage_sort()}
							options={[
								{ value: 'name', label: m.mappage_sort_name() },
								{ value: 'distance', label: m.mappage_sort_distance() },
								{ value: 'updated', label: m.mappage_sort_updated() },
							]}
							value={search().sort ?? 'name'}
							onChange={(v) => {
								if (v === 'distance') device.request()
								void go({
									sort: v === 'name' ? undefined : (v as SiteListSearch['sort']),
								})
							}}
						/>
					</div>
					<Show when={search().sort === 'distance' && device.error()}>
						{(error) => (
							<p role="alert" class="error-text">
								{error() === 'denied'
									? m.mappage_position_denied()
									: m.mappage_position_unavailable()}
							</p>
						)}
					</Show>
				</div>
			</Show>

			{/* "Nothing found" only once the server has answered, too. */}
			<QueryStatus
				pending={q.isPending || (!shown().length && server.pending())}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={
					!all()?.length
						? writer()
							? m.mappage_empty()
							: m.mappage_empty_guest()
						: !shown().length
							? m.mappage_no_results()
							: undefined
				}
			/>
			<Show when={all()?.length && !shown().length && !server.pending()}>
				<div>
					<Button variant="outline" onClick={reset}>
						{m.mappage_reset()}
					</Button>
				</div>
			</Show>

			<Show when={shown().length}>
				<SiteRows sites={shown()} label={m.mappage_entries()} distance={distance} />
			</Show>
		</div>
	)
}
