// Places of lostplace.club around a site: link the site to its entry there, or import others.
// Nothing is asked before the button is pressed. The server sends only a rounded position (backend/src/sites/nearby.ts).
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { NEARBY_RADII, type NearbyRadius } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import type { NearbyPlace, NearbyResult, SiteDetail, SiteListRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show, untrack } from 'solid-js'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { PlaceLink } from '~/components/sites/import-list'
import { guessCategory } from '~/components/sites/import-map-file'
import {
	findMatches,
	genericNames,
	type ImportRow,
	isLikelySame,
} from '~/components/sites/import-parse'
import { createSiteImport, ImportPreview } from '~/components/sites/import-preview'
import { distanceText } from '~/components/sites/map-text'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { siteQuery, sitesQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/sites/$siteId/nearby')({
	loader: async ({ context, params }) => {
		if (params.siteId.length > 64) throw notFound()
		const qc = context.queryClient
		try {
			const [site] = await Promise.all([
				qc.ensureQueryData(siteQuery(params.siteId)),
				qc.ensureQueryData(sitesQuery()),
			])
			return { name: site.name }
		} catch (err) {
			if (isMissing(err, ['SITE_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${m.sitenearby_page_title({ name: loaderData?.name ?? '' })} · ${m.area_spurnase()}`,
			},
		],
	}),
	notFoundComponent: () => <NotFoundCard kind="site" />,
	component: NearbyPage,
})

function NearbyPage() {
	const params = Route.useParams()
	const q = useQuery(() => siteQuery(params().siteId))
	return (
		<Show
			when={q.data}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="site" />
				</Show>
			}
		>
			{(site) => (
				<Show when={site().id} keyed>
					{(_id) => (
						<Show
							when={site().level !== 'view'}
							fallback={<p role="alert">{m.siteform_forbidden()}</p>}
						>
							<Nearby site={site()} />
						</Show>
					)}
				</Show>
			)}
		</Show>
	)
}

/** Closer than this it may be the same place, whatever its name. */
const MATCH_METERS = 500
const MATCHES_MAX = 5

const sourceTitle = (place: NearbyPlace) => m.sitenearby_source({ name: place.name })

/** "Haus in Burg" is no castle: only what stands before the municipality counts. */
const categoryOf = (place: NearbyPlace) => guessCategory(place.name.replace(/ in .*$/, ''))

const importRow = (place: NearbyPlace): ImportRow => ({
	id: String(place.id),
	name: place.name,
	meters: place.meters,
	link: place.url,
	errors: [],
	entry: {
		name: place.name,
		category: categoryOf(place),
		lat: place.lat,
		lng: place.lng,
		sources: [{ text: sourceTitle(place), url: place.url }],
	},
})

/** What may be here already is a match instead. */
const NO_DUPLICATES: ReadonlyMap<string, string> = new Map()

/** Until the list is loaded again after the site was created. */
const asListRow = (site: SiteDetail): SiteListRow => ({
	...site,
	coverPhotoId: site.photos[0]?.id ?? null,
})

function Nearby(props: { site: SiteDetail }) {
	const sites = useQuery(() => sitesQuery())
	const importer = createSiteImport()
	const [radius, setRadius] = createSignal<NearbyRadius>(5)
	const [searching, setSearching] = createSignal(false)
	const [result, setResult] = createSignal<NearbyResult & { radius: NearbyRadius }>()
	useUnsavedChanges(() => !importer.saved() && [...importer.chosen().values()].some(Boolean))

	async function search() {
		const radiusKm = radius()
		setSearching(true)
		const r = await runAction(() => rpc.sites.nearby({ siteId: props.site.id, radiusKm }))
		setSearching(false)
		if (!r) return
		// Ticks stay: the rows go by the place's number.
		setResult({ ...r, radius: radiusKm })
	}

	/** The place now cites `props.site`: no need to ask again. */
	function markLinked(placeId: number) {
		const { id, name } = props.site
		setResult(
			(r) =>
				r && {
					...r,
					places: r.places.map((p) =>
						p.id === placeId ? { ...p, site: { id, name } } : p,
					),
				},
		)
	}

	const places = () => result()?.places ?? []
	const rows = createMemo(() => places().map(importRow))
	const matches = createMemo(() => {
		const found = findMatches(rows(), sites.data ?? [])
		for (const { id, site } of places())
			if (site) found.set(String(id), { ...site, linked: true })
		return found
	})
	const center = () => sites.data?.find((s) => s.id === props.site.id) ?? asListRow(props.site)
	const existingSites = createMemo(() => {
		const meters = (result()?.radius ?? 0) * 1000
		const matched = new Set([...matches().values()].map((s) => s.id))
		const nearby = (sites.data ?? [])
			.filter((s) => s.id !== props.site.id)
			.map((site) => ({ site, meters: distanceMeters(props.site, site) }))
			.filter((s) => s.meters <= meters || matched.has(s.site.id))
			.sort((a, b) => a.meters - b.meters)
			.map((s) => s.site)
		return [center(), ...nearby]
	})

	return (
		<div class="siteform stack gap-4">
			<PageHeader
				title={m.sitenearby_page_title({ name: props.site.name })}
				description={m.sitenearby_intro()}
			/>
			<form
				class="page-section inline-fields"
				onSubmit={(e) => {
					e.preventDefault()
					void search()
				}}
			>
				<div class="stack">
					<span id="sitenearby-radius" class="label-text label">
						{m.sitenearby_radius()}
					</span>
					<SegmentedControl
						labelledBy="sitenearby-radius"
						class="self-start"
						disabled={searching() || importer.busy()}
						options={NEARBY_RADII.map((km) => ({
							value: String(km),
							label: m.mappage_distance_km({ value: km }),
						}))}
						value={String(radius())}
						onChange={(v) => setRadius(NEARBY_RADII.find((km) => String(km) === v)!)}
					/>
					<p class="hint">{m.sitenearby_privacy()}</p>
				</div>
				<Button
					type="submit"
					class="self-start"
					variant={result() ? 'outline' : 'default'}
					disabled={searching() || importer.busy()}
				>
					<Icon name="search" size={16} />
					{searching() ? m.sitenearby_searching() : m.common_search()}
				</Button>
			</form>

			{/* Keyed by the radius searched: a new map fits its pins, linking keeps the ticks. */}
			<Show when={result()?.radius} keyed>
				{(km) => (
					<Show
						when={places().length}
						fallback={<p role="status">{m.sitenearby_none({ km })}</p>}
					>
						<Show when={!result()?.complete}>
							<p class="hint" role="status">
								{m.sitenearby_incomplete()}
							</p>
						</Show>
						<Matches site={props.site} places={places()} onLinked={markLinked} />
						<ImportPreview
							importer={importer}
							rows={rows()}
							duplicates={NO_DUPLICATES}
							hint={m.sitenearby_others_hint()}
							existing={{
								sites: existingSites(),
								center: center(),
								matches: matches(),
							}}
							check="unconfirmed"
							visibility={untrack(() => props.site.visibility)}
							cancel={{ to: '/sites/$siteId', params: { siteId: props.site.id } }}
						/>
					</Show>
				)}
			</Show>
		</div>
	)
}

/** The places that may be the site itself. */
function Matches(props: {
	site: SiteDetail
	places: NearbyPlace[]
	onLinked: (placeId: number) => void
}) {
	const { write, busy } = useSiteWrite()
	const isLinked = (place: NearbyPlace) => place.site?.id === props.site.id
	const matches = createMemo(() => {
		const generic = genericNames(props.places)
		return props.places
			.filter(
				(p) =>
					isLinked(p) ||
					p.meters <= MATCH_METERS ||
					isLikelySame(p, props.site, p.meters, generic),
			)
			.sort((a, b) => Number(isLinked(b)) - Number(isLinked(a)) || a.meters - b.meters)
			.slice(0, MATCHES_MAX)
	})
	const link = (place: NearbyPlace) =>
		write(
			() =>
				rpc.sites.addSource({
					siteId: props.site.id,
					entry: { title: sourceTitle(place), url: place.url },
				}),
			{ success: m.sitenearby_link_done(), done: () => props.onLinked(place.id) },
		)

	return (
		<section class="page-section" aria-labelledby="sitenearby-matches">
			<div class="stack gap-1">
				<h2 id="sitenearby-matches" class="section-title">
					{m.sitenearby_match_title()}
				</h2>
				<p class="hint">
					{matches().length ? m.sitenearby_match_hint() : m.sitenearby_match_none()}
				</p>
			</div>
			<Show when={matches().length}>
				<ul class="divided">
					<For each={matches()}>
						{(place) => (
							<li class="split sitenearby-match">
								<div class="stack gap-1">
									<p class="medium break">{place.name}</p>
									<p class="fine-print">{distanceText(place.meters)}</p>
									<PlaceLink url={place.url} />
								</div>
								<Show
									when={!isLinked(place)}
									fallback={<Pill>{m.sitenearby_linked()}</Pill>}
								>
									<Button
										variant="outline"
										disabled={busy()}
										aria-label={m.sitenearby_link_label({ name: place.name })}
										onClick={() => void link(place)}
									>
										<Icon name="link" size={16} />
										{m.sitenearby_link()}
									</Button>
								</Show>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</section>
	)
}
