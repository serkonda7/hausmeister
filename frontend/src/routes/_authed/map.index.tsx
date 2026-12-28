// The map of all visible sites and the family's pins with a list beside it (phones: map or list).
// Filters, search and the selected entry live in the URL (lib/sites/list-search.ts).
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import {
	SITE_ACCESS,
	SITE_CATEGORIES,
	SITE_CHECKS,
	SITE_CONDITIONS,
	type SiteAccess,
	type SiteCategory,
	type SiteCheck,
	type SiteCondition,
} from 'shared/src/sites/constants'
import {
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	on,
	onCleanup,
	Show,
	untrack,
} from 'solid-js'
import { PinCard } from '~/components/map-pins/pin-card'
import { PinDialog, type PinDraft } from '~/components/map-pins/pin-dialog'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { MapCard } from '~/components/sites/map-card'
import { MapList } from '~/components/sites/map-list'
import { createDevicePosition } from '~/components/sites/map-position'
import { isPin, type MapEntry, pinSearchText, siteSearchText } from '~/components/sites/map-text'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button, buttonVariants } from '~/components/ui/button'
import { MultiCombobox } from '~/components/ui/combobox'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon, iconOf } from '~/components/ui/icons'
import { QueryStatus } from '~/components/ui/query-status'
import { SearchBar } from '~/components/ui/search-bar'
import { locationsQuery } from '~/lib/items/queries'
import { pinMarker } from '~/lib/map-pins/labels'
import { invalidateMapPins, mapPinsQuery } from '~/lib/map-pins/queries'
import { rpc } from '~/lib/rpc'
import {
	SITE_CATEGORY_ICONS,
	siteAccessLabel,
	siteCategoryLabel,
	siteCheckLabel,
	siteConditionLabel,
	siteMarker,
} from '~/lib/sites/labels'
import {
	distanceMeters,
	filterSites,
	type MapSearch,
	matchesWords,
	parseMapSearch,
} from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/map/')({
	validateSearch: (raw: Record<string, unknown>): MapSearch => parseMapSearch(raw),
	beforeLoad: ({ context }) => {
		if (!context.user.canOpenMap) throw notFound()
	},
	loader: async ({ context }) => {
		const qc = context.queryClient
		// For the pin dialog.
		if (can(context.user, 'map.write')) void qc.prefetchQuery(locationsQuery())
		await Promise.all([qc.ensureQueryData(sitesQuery()), qc.ensureQueryData(mapPinsQuery())])
	},
	head: () => ({ meta: [{ title: `${m.nav_map()} · ${m.app_name()}` }] }),
	component: MapPage,
})

const NO_FILTERS = {
	q: undefined,
	cat: undefined,
	access: undefined,
	cond: undefined,
	check: undefined,
} satisfies Partial<MapSearch>

const byName = (a: MapEntry, b: MapEntry) => a.name.localeCompare(b.name, 'de')

/** Phones switch between map and list; wider screens show both. */
function createPhone() {
	const query = window.matchMedia('(width < 48rem)')
	const [phone, setPhone] = createSignal(query.matches)
	const update = () => setPhone(query.matches)
	query.addEventListener('change', update)
	onCleanup(() => query.removeEventListener('change', update))
	return phone
}

function MapPage() {
	const ctx = Route.useRouteContext()
	const search = Route.useSearch()
	const navigate = useNavigate({ from: '/map/' })
	const sites = useQuery(() => sitesQuery())
	const pins = useQuery(() => mapPinsQuery())
	const pinWrite = useSiteWrite(invalidateMapPins)
	const writer = () => can(ctx().user, 'map.write')
	const phone = createPhone()
	const device = createDevicePosition()

	const all = (): MapEntry[] => [...(sites.data ?? []), ...(pins.data ?? [])]
	const server = createSiteSearch(() => search().q?.trim() ?? '')
	const distance = (entry: MapEntry) => {
		const at = device.position()
		return at ? distanceMeters(at, entry) : undefined
	}
	const filtered = () => !!(search().cat || search().access || search().cond || search().check)
	const shown = createMemo(() => {
		const at = search().sort === 'distance' ? device.position() : undefined
		// The filters are about sites; pins have none of that.
		const foundPins = filtered()
			? []
			: (pins.data ?? []).filter((p) => matchesWords(search().q, pinSearchText(p)))
		const list: MapEntry[] = [
			...filterSites(sites.data ?? [], search(), siteSearchText, server.found()),
			...foundPins,
		].sort(byName)
		// Stable: equal times stay in name order.
		if (search().sort === 'updated') {
			return list.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		}
		return at ? list.sort((a, b) => distanceMeters(at, a) - distanceMeters(at, b)) : list
	})
	const selected = createMemo(() => shown().find((s) => s.id === search().site))
	const selectedSite = () => {
		const s = selected()
		return s && !isPin(s) ? s : undefined
	}
	const selectedPin = () => {
		const s = selected()
		return s && isPin(s) ? s : undefined
	}
	const listShown = () => !phone() || search().view === 'list'

	const go = (patch: Partial<MapSearch>, replace = true) =>
		navigate({
			search: ((prev: MapSearch) => ({ ...prev, ...patch })) as never,
			replace,
			resetScroll: false,
		})
	// A row on a phone shows its pin: a history step, so back returns to the list.
	const selectRow = (id: string) =>
		void (phone() ? go({ site: id, view: undefined }, false) : go({ site: id }))

	// Read once: the map shows the linked entry, otherwise everything.
	const initialView = untrack(() => {
		const s = all().find((x) => x.id === search().site)
		return s ? { lat: s.lat, lng: s.lng, zoom: 13 } : ('fit' as const)
	})
	const markers = createMemo(() =>
		shown().map((s) => (isPin(s) ? pinMarker(s) : siteMarker(s.id, s.name, s))),
	)

	// Right click or long press: a pin to adjust, then "new entry here".
	const [spot, setSpot] = createSignal<MapPoint>()

	const [pinDraft, setPinDraft] = createSignal<PinDraft>()

	// Search box: the URL follows after a short pause.
	const [text, setText] = createSignal(untrack(() => search().q) ?? '')
	createEffect(
		on(
			() => search().q,
			(q) => {
				if ((q ?? '') !== text().trim()) setText(q ?? '')
			},
			{ defer: true },
		),
	)
	let timer: ReturnType<typeof setTimeout> | undefined
	onCleanup(() => clearTimeout(timer))
	const applyText = () => {
		clearTimeout(timer)
		void go({ q: text().trim() || undefined })
	}

	// `?sort=distance` from a link or a reload asks for the position, too.
	createEffect(() => {
		if (search().sort === 'distance' && !device.position()) untrack(device.request)
	})

	const [filtersOpen, setFiltersOpen] = createSignal(false)
	const reset = () => {
		clearTimeout(timer)
		setText('')
		void go(NO_FILTERS)
	}

	// "Nothing found" only once the server has answered, too.
	const emptyState = () => (
		<div class="mappage-empty stack">
			<Show when={!server.pending()} fallback={<p class="hint">{m.common_loading()}</p>}>
				<Show
					when={all().length}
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
					<Button variant="outline" onClick={reset}>
						{m.mappage_reset()}
					</Button>
				</Show>
			</Show>
		</div>
	)

	return (
		<div class="mappage" data-view={search().view ?? 'map'}>
			<div class="mappage-head stack">
				<div class="mappage-title split">
					<h1 class="page-title">{m.nav_map()}</h1>
					<Show when={writer()}>
						<div class="row">
							<Link to="/map/import" class={buttonVariants({ variant: 'outline' })}>
								<Icon name="upload" size={18} /> {m.siteimport_open()}
							</Link>
							<AddMenu onPin={() => setPinDraft({})}>
								<Icon name="plus" size={18} /> {m.mappage_new()}
							</AddMenu>
						</div>
					</Show>
				</div>
				<div class="row">
					<form
						class="grow"
						onSubmit={(e) => {
							e.preventDefault()
							applyText()
						}}
					>
						<SearchBar
							class="full-width"
							ariaLabel={m.mappage_search()}
							placeholder={m.common_search_placeholder()}
							value={text()}
							onInput={(v) => {
								setText(v)
								clearTimeout(timer)
								timer = setTimeout(applyText, 300)
							}}
						/>
					</form>
					<Button
						variant="outline"
						class="mappage-filter-toggle"
						aria-label={m.mappage_filter()}
						aria-expanded={filtersOpen() || filtered()}
						data-active={filtered() ? '' : undefined}
						onClick={() => setFiltersOpen((v) => !v)}
					>
						<Icon name="filter" size={18} />
					</Button>
					<SegmentedControl
						class="mappage-view no-shrink"
						ariaLabel={m.mappage_view()}
						options={[
							{
								value: 'map',
								label: m.mappage_view_map(),
								icon: iconOf('map'),
								iconOnly: true,
							},
							{
								value: 'list',
								label: m.mappage_view_list(),
								icon: iconOf('list'),
								iconOnly: true,
							},
						]}
						value={search().view ?? 'map'}
						onChange={(v) =>
							void go({ view: v === 'list' ? 'list' : undefined }, false)
						}
					/>
				</div>
				<div class="mappage-more" data-open={filtersOpen() || filtered() ? '' : undefined}>
					<MultiCombobox
						ariaLabel={m.mappage_categories()}
						placeholder={m.mappage_categories()}
						options={SITE_CATEGORIES.map((c) => ({
							value: c,
							label: siteCategoryLabel(c),
							icon: iconOf(SITE_CATEGORY_ICONS[c]),
						}))}
						values={[...(search().cat ?? [])]}
						onChange={(v) =>
							void go({ cat: v.length ? (v as SiteCategory[]) : undefined })
						}
					/>
					<MultiCombobox
						ariaLabel={m.site_access()}
						placeholder={m.site_access()}
						options={SITE_ACCESS.map((a) => ({ value: a, label: siteAccessLabel(a) }))}
						values={[...(search().access ?? [])]}
						onChange={(v) =>
							void go({ access: v.length ? (v as SiteAccess[]) : undefined })
						}
					/>
					<MultiCombobox
						ariaLabel={m.site_condition()}
						placeholder={m.site_condition()}
						options={SITE_CONDITIONS.map((c) => ({
							value: c,
							label: siteConditionLabel(c),
						}))}
						values={[...(search().cond ?? [])]}
						onChange={(v) =>
							void go({ cond: v.length ? (v as SiteCondition[]) : undefined })
						}
					/>
					<MultiCombobox
						ariaLabel={m.site_check()}
						placeholder={m.site_check()}
						options={SITE_CHECKS.map((c) => ({ value: c, label: siteCheckLabel(c) }))}
						values={[...(search().check ?? [])]}
						onChange={(v) =>
							void go({ check: v.length ? (v as SiteCheck[]) : undefined })
						}
					/>
				</div>
			</div>

			<div class="mappage-list">
				<QueryStatus
					pending={sites.isPending}
					error={sites.isError ? m.map_load_failed() : undefined}
				/>
				<div class="mappage-sort split">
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
							void go({ sort: v === 'name' ? undefined : (v as MapSearch['sort']) })
						}}
					/>
				</div>
				<Show when={search().sort === 'distance' && device.error()}>
					{(error) => (
						<p role="alert" class="error-text mappage-pad">
							{error() === 'denied'
								? m.mappage_position_denied()
								: m.mappage_position_unavailable()}
						</p>
					)}
				</Show>
				<Show
					when={shown().length}
					fallback={<Show when={listShown()}>{emptyState()}</Show>}
				>
					<MapList
						entries={shown()}
						label={m.mappage_entries()}
						selected={search().site}
						shown={listShown()}
						distance={distance}
						onSelect={selectRow}
					/>
				</Show>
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
					onLocate={device.setPosition}
				/>
				<Show when={writer()}>
					<AddMenu class="mappage-fab" onPin={() => setPinDraft({})}>
						<Icon name="plus" size={22} />
					</AddMenu>
				</Show>
			</div>

			<Show
				when={spot()}
				fallback={
					<Show
						when={selected()?.id}
						keyed
						fallback={
							<Show when={!shown().length && !listShown()}>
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
											onEdit={() => setPinDraft({ pin: pin() })}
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
							<Link
								to="/map/new"
								search={{
									lat: Number(at().lat.toFixed(6)),
									lng: Number(at().lng.toFixed(6)),
								}}
								class={buttonVariants()}
							>
								<Icon name="plus" size={18} /> {m.nav_map_add()}
							</Link>
							<Button variant="secondary" onClick={() => setPinDraft({ at: at() })}>
								<Icon name="map-pin" size={18} /> {m.mappin_add()}
							</Button>
							<Button variant="outline" onClick={() => setSpot(undefined)}>
								{m.common_cancel()}
							</Button>
						</div>
					</div>
				)}
			</Show>

			<PinDialog
				draft={pinDraft()}
				onClose={() => setPinDraft(undefined)}
				onCreated={(id) => {
					setSpot(undefined)
					void go({ ...NO_FILTERS, view: undefined, site: id })
				}}
			/>
		</div>
	)
}

/** "New": an entry about a historic site, or a pin of the family. */
function AddMenu(props: { class?: string; onPin: () => void; children: JSX.Element }) {
	const navigate = useNavigate()
	return (
		<DropdownMenu>
			<DropdownMenuTrigger class={props.class} aria-label={m.mappage_add_menu()}>
				{props.children}
			</DropdownMenuTrigger>
			<DropdownMenuContent aria-label={m.mappage_add_menu()}>
				<DropdownMenuItem onSelect={() => void navigate({ to: '/map/new' })}>
					<Icon name="building-castle" size={18} /> {m.nav_map_add()}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => props.onPin()}>
					<Icon name="map-pin" size={18} /> {m.mappin_add()}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}
