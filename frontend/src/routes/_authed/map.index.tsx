// The map of all visible sites and the family's pins; /sites lists the same.
// Filters, search and the selected entry live in the URL (lib/sites/list-search.ts).
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createEffect, createMemo, createSignal, Show, untrack } from 'solid-js'
import { PinCard } from '~/components/map-pins/pin-card'
import { PinDialog } from '~/components/map-pins/pin-dialog'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { createEntryList } from '~/components/sites/entry-list'
import { MapCard } from '~/components/sites/map-card'
import { isPin } from '~/components/sites/map-text'
import { SitesToolbar } from '~/components/sites/sites-toolbar'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { locationsQuery } from '~/lib/items/queries'
import { pinMarker } from '~/lib/map-pins/labels'
import { invalidateMapPins, mapPinsQuery } from '~/lib/map-pins/queries'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { siteMarker } from '~/lib/sites/labels'
import { isNarrowed, type MapSearch, NO_FILTERS, parseMapSearch } from '~/lib/sites/list-search'
import { lastMapView, rememberMapView } from '~/lib/sites/map-view'
import { sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/map/')({
	validateSearch: (raw: Record<string, unknown>): MapSearch => parseMapSearch(raw),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context }) => {
		const qc = context.queryClient
		// For the pin dialog.
		if (can(context.user, 'map.write')) void qc.prefetchQuery(locationsQuery())
		await Promise.all([qc.ensureQueryData(sitesQuery()), qc.ensureQueryData(mapPinsQuery())])
	},
	head: () => ({ meta: [{ title: `${m.nav_map()} · ${m.area_spurnase()}` }] }),
	component: MapPage,
})

/** A spot on the map for the page of a new entry or pin. */
const spotSearch = (at: MapPoint) => ({
	lat: Number(at.lat.toFixed(6)),
	lng: Number(at.lng.toFixed(6)),
})

function MapPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/map/' })
	const list = createEntryList(search)
	const { shown, distance } = list
	const pinWrite = useSiteWrite(invalidateMapPins)
	const writer = () => can(ctx().user, 'map.write')
	const selected = createMemo(() => shown().find((s) => s.id === search().site))
	const selectedSite = () => {
		const s = selected()
		return s && !isPin(s) ? s : undefined
	}
	const selectedPin = () => {
		const s = selected()
		return s && isPin(s) ? s : undefined
	}

	const go = (patch: Partial<MapSearch>) =>
		navigate({
			search: ((prev: MapSearch) => ({ ...prev, ...patch })) as never,
			replace: true,
			resetScroll: false,
		})

	/** The filters as text; selecting an entry doesn't change it. */
	const filters = createMemo(() => {
		const { q, cat, access, cond, check } = search()
		return JSON.stringify([q, cat, access, cond, check])
	})
	// Read once: where the map was left, or the linked entry, otherwise everything.
	const initialView = untrack(() => {
		const { site } = search()
		const last = lastMapView(filters(), site)
		if (last) return last
		const s = list.all().find((x) => x.id === site)
		return s ? { lat: s.lat, lng: s.lng, zoom: 13 } : ('fit' as const)
	})
	const [view, setView] = createSignal<Parameters<typeof rememberMapView>[0]['at']>()
	createEffect(() => {
		const at = view()
		if (at) rememberMapView({ at, filters: filters(), site: search().site })
	})
	const markers = createMemo(() =>
		shown().map((s) => (isPin(s) ? pinMarker(s) : siteMarker(s.id, s.name, s))),
	)

	// Right click or long press: a pin to adjust, then "new entry here".
	const [spot, setSpot] = createSignal<MapPoint>()

	const [editedPin, setEditedPin] = createSignal<MapPinRow>()

	// "Nothing found" only once the server has answered, too.
	const emptyState = () => (
		<div class="mappage-empty stack">
			<Show when={!list.searching()} fallback={<p class="hint">{m.common_loading()}</p>}>
				<Show
					when={list.all().length}
					fallback={
						<>
							<p class="medium">
								{writer() ? m.mappage_empty() : m.mappage_empty_guest()}
							</p>
							<Show when={writer()}>
								<p class="hint">{m.mappage_empty_hint()}</p>
								<Link to="/map/new" class={buttonVariants()}>
									<Icon name="plus" size={18} /> {m.nav_map_add()}
								</Link>
								<Link
									to="/map/import"
									class={buttonVariants({ variant: 'outline' })}
								>
									<Icon name="upload" size={18} /> {m.siteimport_many()}
								</Link>
							</Show>
						</>
					}
				>
					<p class="medium">{m.mappage_no_results()}</p>
					<Button variant="outline" onClick={() => void go(NO_FILTERS)}>
						{m.mappage_reset()}
					</Button>
				</Show>
			</Show>
		</div>
	)

	return (
		<div class="mappage">
			<div class="mappage-head">
				<SitesToolbar
					title={m.nav_map()}
					search={search()}
					onChange={(patch) => void go(patch)}
					count={shown().length}
					canAdd={writer()}
				/>
				<QueryStatus
					pending={list.loading()}
					error={list.error() ? actionErrorText(list.error()) : undefined}
				/>
			</div>

			<div class="mappage-map">
				<SiteMap
					view={initialView}
					markers={markers()}
					selectedId={selected()?.id}
					onSelect={(id) => {
						setSpot(undefined)
						void go({ site: id })
					}}
					onMapClick={() => {
						if (search().site) void go({ site: undefined })
					}}
					onContextMenu={writer() ? setSpot : undefined}
					picker={spot()}
					onPick={setSpot}
					onLocate={list.device.setPosition}
					onView={setView}
					// Without a list beside it, matches elsewhere would go unnoticed.
					reveal={
						isNarrowed(search())
							? shown()
									.map((s) => s.id)
									.join()
							: undefined
					}
				/>
			</div>

			<Show
				when={spot()}
				fallback={
					<Show
						when={selected()?.id}
						keyed
						fallback={
							<Show when={!shown().length && !list.loading() && !list.error()}>
								<div class="mappage-card mappage-card-plain">{emptyState()}</div>
							</Show>
						}
					>
						{(_id) => (
							<>
								<Show when={selectedSite()}>
									{(site) => (
										<MapCard
											site={site()}
											distance={distance(site())}
											onClose={() => void go({ site: undefined })}
										/>
									)}
								</Show>
								<Show when={selectedPin()}>
									{(pin) => (
										<PinCard
											pin={pin()}
											distance={distance(pin())}
											canEdit={writer()}
											onEdit={() => setEditedPin(pin())}
											onDelete={() => {
												const { id, version } = pin()
												return pinWrite.write(() =>
													rpc.mapPins.delete({ id, version }),
												)
											}}
											onClose={() => void go({ site: undefined })}
										/>
									)}
								</Show>
							</>
						)}
					</Show>
				}
			>
				{(at) => (
					<div class="mappage-card mappage-card-plain" role="status">
						<p class="medium">{m.mappage_spot()}</p>
						<div class="cluster">
							<Link to="/map/new" search={spotSearch(at())} class={buttonVariants()}>
								<Icon name="plus" size={18} /> {m.nav_map_add()}
							</Link>
							<Link
								to="/map/pin"
								search={spotSearch(at())}
								class={buttonVariants({ variant: 'secondary' })}
							>
								<Icon name="map-pin" size={18} /> {m.mappin_add()}
							</Link>
							<Button variant="outline" onClick={() => setSpot(undefined)}>
								{m.common_cancel()}
							</Button>
						</div>
					</div>
				)}
			</Show>

			<PinDialog pin={editedPin()} onClose={() => setEditedPin(undefined)} />
		</div>
	)
}
