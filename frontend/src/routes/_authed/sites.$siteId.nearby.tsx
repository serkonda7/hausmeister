// Places of lostplace.club around a site: link the site to its entry there, or import others.
// Nothing is asked before the button is pressed. The server sends only a rounded position (backend/src/sites/nearby.ts).
import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { NEARBY_RADII, type NearbyRadius } from 'shared/src/sites/constants'
import type { NearbyPlace, NearbyResult, SiteDetail, SiteListRow } from 'shared/src/sites/types'
import { createMemo, createSignal, Show, untrack } from 'solid-js'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { genericNames, isLikelySame, SIMILAR_NAME_METERS } from '~/components/sites/import-parse'
import { createSiteImport } from '~/components/sites/import-preview'
import { NearbyCompare } from '~/components/sites/nearby-compare'
import { NearbyPlaces, placeSource } from '~/components/sites/nearby-places'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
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

/** Until the list is loaded again after the site was created. */
const asListRow = (site: SiteDetail): SiteListRow => ({
	...site,
	coverPhotoId: site.photos[0]?.id ?? null,
})

const focusSoon = (id: string) => queueMicrotask(() => document.getElementById(id)?.focus())

function Nearby(props: { site: SiteDetail }) {
	const sites = useQuery(() => sitesQuery())
	const importer = createSiteImport({ nearby: true })
	const { write, busy: linking } = useSiteWrite()
	const [radius, setRadius] = createSignal<NearbyRadius>(5)
	const [searching, setSearching] = createSignal(false)
	const [result, setResult] = createSignal<NearbyResult>()
	/** Suggestions that are not the site. */
	const [rejected, setRejected] = createSignal<ReadonlySet<number>>(new Set())
	/** The suggestion whose pin was chosen; otherwise the nearest comes first. */
	const [picked, setPicked] = createSignal<number>()
	useUnsavedChanges(() => !importer.saved() && [...importer.chosen().values()].some(Boolean))

	async function search() {
		setSearching(true)
		const r = await runAction(() => rpc.sites.nearby({ siteId: props.site.id }))
		setSearching(false)
		if (!r) return
		setResult(r)
		focusSoon('sitenearby-compare')
	}

	const places = () => result()?.places ?? []
	const linked = createMemo(() => places().filter((p) => p.site?.id === props.site.id))
	/** The places that may be the site itself, whatever the radius. */
	const suggestions = createMemo(() => {
		if (linked().length) return []
		const generic = genericNames(places())
		return places()
			.filter(
				(p) =>
					p.meters <= MATCH_METERS ||
					(p.meters <= SIMILAR_NAME_METERS &&
						isLikelySame(p, props.site, p.meters, generic)),
			)
			.slice(0, MATCHES_MAX)
	})
	const open = createMemo(() => suggestions().filter((p) => !rejected().has(p.id)))
	const current = () => open().find((p) => p.id === picked()) ?? open()[0]

	const link = (place: NearbyPlace) =>
		write(
			() => {
				const { text: title, url } = placeSource(place)
				return rpc.sites.addSource({ siteId: props.site.id, entry: { title, url } })
			},
			{
				success: m.sitenearby_link_done(),
				done: () => {
					// The place now cites the site: no need to ask again.
					const { id, name } = props.site
					setResult(
						(r) =>
							r && {
								...r,
								places: r.places.map((p) =>
									p.id === place.id ? { ...p, site: { id, name } } : p,
								),
							},
					)
					focusSoon('sitenearby-compare')
				},
			},
		)
	function reject(place: NearbyPlace) {
		setRejected(new Set([...rejected(), place.id]))
		if (!open().length) focusSoon('sitenearby-compare')
	}
	function compare(placeId: number) {
		setPicked(placeId)
		document.getElementById('sitenearby-compare')?.scrollIntoView({ block: 'center' })
	}

	const center = () => sites.data?.find((s) => s.id === props.site.id) ?? asListRow(props.site)
	const allSites = createMemo(() => {
		const list = sites.data ?? []
		return list.some((s) => s.id === props.site.id) ? list : [center(), ...list]
	})
	const complete = () => {
		const meters = result()?.completeMeters ?? null
		return meters === null || meters >= radius() * 1000
	}

	return (
		<div class="sitenearby stack gap-4">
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
						disabled={importer.busy()}
						options={NEARBY_RADII.map((km) => ({
							value: String(km),
							label: m.mappage_distance_km({ value: km }),
						}))}
						value={String(radius())}
						onChange={(v) => setRadius(NEARBY_RADII.find((km) => String(km) === v)!)}
					/>
					<Show when={!result()}>
						<p class="hint">{m.sitenearby_privacy()}</p>
					</Show>
				</div>
				<Show when={!result()}>
					<Button type="submit" class="self-start" disabled={searching()}>
						<Icon name="search" size={16} />
						{searching() ? m.sitenearby_searching() : m.common_search()}
					</Button>
				</Show>
			</form>

			<Show when={result()}>
				<NearbyPlaces
					importer={importer}
					places={places()}
					open={open()}
					rejected={rejected()}
					onCompare={compare}
					radiusKm={radius()}
					complete={complete()}
					sites={allSites()}
					center={center()}
					visibility={untrack(() => props.site.visibility)}
				>
					<NearbyCompare
						site={props.site}
						linked={linked()}
						suggestions={suggestions()}
						current={current()}
						busy={linking() || importer.busy()}
						onLink={(place) => void link(place)}
						onReject={reject}
						onAgain={() => {
							setRejected(new Set<number>())
							focusSoon('sitenearby-compare')
						}}
					/>
				</NearbyPlaces>
			</Show>
		</div>
	)
}
