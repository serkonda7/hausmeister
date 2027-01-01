// The map of all visible sites and the family's pins; /sites lists the same.
// Filters, search and the selected entry live in the URL (lib/sites/list-search.ts).
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { distanceMeters } from 'shared/src/sites/distance'
import { SITE_SHAPE_POINTS_MAX } from 'shared/src/sites/shape'
import { createEffect, createMemo, createSignal, Show, untrack } from 'solid-js'
import { PinCard } from '~/components/map-pins/pin-card'
import { PinDialog } from '~/components/map-pins/pin-dialog'
import { MeasureCard } from '~/components/map/measure-card'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { createEntryList } from '~/components/sites/entry-list'
import { createDevicePosition } from '~/components/sites/map-position'
import { MapSheet } from '~/components/sites/map-sheet'
import { distanceText, isPin, type MapEntry } from '~/components/sites/map-text'
import { formatCoordinates } from '~/components/sites/position-parse'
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
import { savedFiltersQuery } from '~/lib/saved-filters'
import { siteMarker } from '~/lib/sites/labels'
import {
	isNarrowed,
	type MapSearch,
	type NewSiteSearch,
	NO_FILTERS,
	parseMapSearch,
	parseNewSiteSearch,
	patchSiteSearch,
} from '~/lib/sites/list-search'
import { filtersText, lastMapView, rememberMapView } from '~/lib/sites/map-view'
import { sitesQuery } from '~/lib/sites/queries'

/** `lat` and `lng`: a spot to show, taken out of the URL once the map has it. */
type MapPageSearch = MapSearch & NewSiteSearch

export const Route = createFileRoute('/_authed/map/')({
	validateSearch: (raw: Record<string, unknown>): MapPageSearch => ({
		...parseMapSearch(raw),
		...parseNewSiteSearch(raw),
	}),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context }) => {
		const qc = context.queryClient
		void qc.prefetchQuery(savedFiltersQuery('sites'))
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
	const { shown } = list
	// The selected entry's sheet or card says how far away it is from here.
	const device = createDevicePosition()
	const distance = (entry: MapEntry) => {
		const at = device.position()
		return at ? distanceMeters(at, entry) : undefined
	}
	const pinWrite = useSiteWrite(invalidateMapPins)
	const writer = () => can(ctx().user, 'map.write')
	/** The radius' centre is on the map even if the other filters leave it out. */
	const onMap = createMemo((): MapEntry[] => {
		const center = list.reference()
		return !center || shown().includes(center) ? shown() : [center, ...shown()]
	})
	const selected = createMemo(() => onMap().find((s) => s.id === search().site))
	const selectedSite = () => {
		const s = selected()
		return s && !isPin(s) ? s : undefined
	}
	const selectedPin = () => {
		const s = selected()
		return s && isPin(s) ? s : undefined
	}

	const go = (patch: Partial<MapPageSearch>) =>
		navigate({
			search: ((prev: MapPageSearch) => patchSiteSearch(prev, patch)) as never,
			replace: true,
			resetScroll: false,
		})

	/** Shows what is around an entry; its card makes room for that. */
	const nearSearch = (id: string) =>
		id === search().near ? undefined : () => void go({ near: id, site: undefined })

	const filters = createMemo(() => filtersText(search()))
	// Read once: where the map was left, or the linked entry, otherwise everything.
	const initialView = untrack(() => {
		const { site, lat, lng } = search()
		if (lat !== undefined && lng !== undefined) return { lat, lng, zoom: 15 }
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
		onMap().map((s) => {
			const marker = isPin(s) ? pinMarker(s) : siteMarker(s.id, s.name, s)
			if (s.id === list.reference()?.id) return { ...marker, center: true }
			const meters = list.distance(s)
			return meters === undefined ? marker : { ...marker, distance: distanceText(meters) }
		}),
	)

	// Right click, long press or searched coordinates: a pin to adjust, then "new entry here".
	const [spot, setSpot] = createSignal<MapPoint>()

	const [editedPin, setEditedPin] = createSignal<MapPinRow>()

	// The points of the distance being measured; undefined: not measuring.
	const [measure, setMeasure] = createSignal<MapPoint[]>()
	/** The same while one of them is being dragged. */
	const [dragged, setDragged] = createSignal<MapPoint[]>()
	const toggleMeasure = () => {
		if (measure()) return setMeasure(undefined)
		setSpot(undefined)
		if (search().site) void go({ site: undefined })
		setMeasure([])
	}
	/** Where the map moves to: a new object for each search, also for the same spot. */
	const [focus, setFocus] = createSignal<MapPoint>()
	/** Searched coordinates get a temporary pin. */
	const showPosition = (at: MapPoint) => {
		setMeasure(undefined)
		setSpot(at)
		setFocus({ ...at })
		void go({ q: undefined, site: undefined, lat: undefined, lng: undefined })
	}
	createEffect(() => {
		const { lat, lng } = search()
		if (lat !== undefined && lng !== undefined) untrack(() => showPosition({ lat, lng }))
	})
	const measureLine = createMemo(() => {
		const points = measure()
		return points && { kind: 'line' as const, points }
	})
	/** An entry tapped while measuring is the next point, at its exact position. */
	const measureTo = (points: MapPoint[], id: string) => {
		const at = onMap().find((s) => s.id === id)
		if (at && points.length < SITE_SHAPE_POINTS_MAX)
			setMeasure([...points, { lat: at.lat, lng: at.lng }])
	}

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
					onCoordinates={showPosition}
					entries={list.all()}
					reference={list.reference()}
					referenceMissing={list.referenceMissing()}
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
						const points = measure()
						if (points) return measureTo(points, id)
						setSpot(undefined)
						void go({ site: id })
					}}
					onMapClick={() => {
						if (search().site) void go({ site: undefined })
					}}
					onContextMenu={writer() && !measure() ? setSpot : undefined}
					drawing={measureLine()}
					onDraw={(points) => {
						setDragged(undefined)
						setMeasure(points)
					}}
					onDrawing={setDragged}
					measuring={!!measure()}
					onToggleMeasure={toggleMeasure}
					picker={spot()}
					focus={focus()}
					onPick={setSpot}
					onLocate={device.setPosition}
					onView={setView}
					// A new centre or radius: everything within it.
					fitTo={list.reference() && `${search().near} ${search().radius}`}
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
						when={!measure() && selected()?.id}
						keyed
						fallback={
							<Show
								when={
									!measure() &&
									!shown().length &&
									!list.loading() &&
									!list.error()
								}
							>
								<div class="mappage-card mappage-card-plain">{emptyState()}</div>
							</Show>
						}
					>
						{(_id) => (
							<>
								<Show when={selectedSite()}>
									{(site) => (
										<MapSheet
											site={site()}
											// Whoever may write the map may edit every site they see.
											canEdit={writer()}
											distance={distance(site())}
											onNear={nearSearch(site().id)}
											onClose={() => void go({ site: undefined })}
										/>
									)}
								</Show>
								<Show when={selectedPin()}>
									{(pin) => (
										<PinCard
											pin={pin()}
											distance={distance(pin())}
											onNear={nearSearch(pin().id)}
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
						<div>
							<Show when={writer()}>
								<p class="medium">{m.mappage_spot()}</p>
							</Show>
							<p class={writer() ? 'hint' : 'medium'}>{formatCoordinates(at())}</p>
						</div>
						<div class="cluster">
							<Show when={writer()}>
								<Link
									to="/map/new"
									search={spotSearch(at())}
									class={buttonVariants()}
								>
									<Icon name="plus" size={18} /> {m.nav_map_add()}
								</Link>
								<Link
									to="/map/pin"
									search={spotSearch(at())}
									class={buttonVariants({ variant: 'secondary' })}
								>
									<Icon name="map-pin" size={18} /> {m.mappin_add()}
								</Link>
							</Show>
							<Button variant="outline" onClick={() => setSpot(undefined)}>
								{writer() ? m.common_cancel() : m.common_close()}
							</Button>
						</div>
					</div>
				)}
			</Show>

			<Show when={measure()}>
				{(points) => (
					<MeasureCard
						points={points()}
						dragged={dragged()}
						onChange={setMeasure}
						onDone={() => setMeasure(undefined)}
					/>
				)}
			</Show>

			<PinDialog pin={editedPin()} onClose={() => setEditedPin(undefined)} />
		</div>
	)
}
