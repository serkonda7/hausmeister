// One trip: its stops in order (the visits of that day or days) and the route map.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { formatIsoDay, formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { TripDetail, TripStop } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { isMissing } from '~/components/items/not-found'
import { SiteMap } from '~/components/map/site-map'
import { ExploreNotFound } from '~/components/sites/not-found'
import { TripDialog } from '~/components/sites/trip-dialog'
import { tripDates } from '~/components/sites/trip-format'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { VisitDialog } from '~/components/sites/visit-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { rpc } from '~/lib/rpc'
import { forgetTrip, sitesQuery, tripQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/trips/$tripId')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context, params }) => {
		if (params.tripId.length > 64) throw notFound()
		const qc = context.queryClient
		// Read by the "add stop" dialog.
		if (can(context.user, 'map.write')) void qc.prefetchQuery(sitesQuery())
		try {
			const trip = await qc.ensureQueryData(tripQuery(params.tripId))
			return { title: trip.title }
		} catch (err) {
			if (isMissing(err, ['TRIP_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.title ?? m.trips_not_found_title()} · ${m.app_name()}` }],
	}),
	notFoundComponent: () => <ExploreNotFound kind="trip" />,
	component: TripPage,
})

function TripPage() {
	const params = Route.useParams()
	const q = useQuery(() => tripQuery(params().tripId))
	return (
		<Show
			when={q.data}
			fallback={
				<Show when={q.isError}>
					<ExploreNotFound kind="trip" />
				</Show>
			}
		>
			{(trip) => (
				<Show when={trip().id} keyed>
					{(_id) => <TripView trip={trip()} />}
				</Show>
			)}
		</Show>
	)
}

function Stop(props: { stop: TripStop; number: number; showDate: boolean }) {
	const s = () => props.stop
	return (
		<li id={`stop-${s().visitId}`} tabindex={-1} class="trip-stop">
			<div class="trip-stop-when">
				<span class="trip-stop-number" aria-hidden="true">
					{props.number}
				</span>
				<span class="fine-print numeric">{s().visitedAt}</span>
			</div>
			<div class="stack gap-1 grow">
				<Show when={props.showDate}>
					<p class="fine-print">{formatIsoDay(s().visitedOn)}</p>
				</Show>
				<Link
					to="/sites/$siteId"
					params={{ siteId: s().site.id }}
					class="medium hover-link break touch-line"
				>
					{s().site.name}
				</Link>
				<Show when={s().notes}>
					<p class="small pre-line">{s().notes}</p>
				</Show>
				<Show when={s().photoIds.length}>
					<ul class="thumb-row">
						<For each={s().photoIds}>
							{(id, i) => (
								<li>
									<a
										href={sitePhotoUrl(id)}
										target="_blank"
										rel="noopener"
										class="thumb focus-ring"
										aria-label={m.attachments_photo_alt({
											n: i() + 1,
											total: s().photoIds.length,
										})}
									>
										<img
											src={sitePhotoUrl(id, 'thumb')}
											alt=""
											loading="lazy"
										/>
									</a>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</div>
		</li>
	)
}

function TripView(props: { trip: TripDetail }) {
	const t = () => props.trip
	const { write, qc } = useSiteWrite()
	const navigate = useNavigate()
	const [editing, setEditing] = createSignal(false)
	const [adding, setAdding] = createSignal(false)
	const [selected, setSelected] = createSignal<string>()

	const route = createMemo(() =>
		t().stops.map((s) => ({
			id: s.visitId,
			lat: s.site.lat,
			lng: s.site.lng,
			label: s.site.name,
		})),
	)
	const severalDays = () => new Set(t().stops.map((s) => s.visitedOn)).size > 1
	const summary = () =>
		[
			tripDates(t()),
			t().distanceKm != null && m.trips_km({ km: formatNumber(t().distanceKm!, 1) }),
			t().companions && m.site_with({ who: t().companions! }),
		]
			.filter(Boolean)
			.join(' · ')

	const remove = () => {
		const { id, version, title } = t()
		return write(() => rpc.trips.delete({ id, version }), {
			success: m.trips_deleted({ name: title }),
			done: async () => {
				await navigate({ to: '/trips', replace: true })
				forgetTrip(qc, id)
			},
		})
	}

	return (
		<article class="stack gap-4">
			<PageHeader title={t().title} description={summary()}>
				<div class="row">
					<Show when={t().canEdit}>
						<Button variant="outline" onClick={() => setEditing(true)}>
							<Icon name="pencil" size={16} />
							{m.item_action_edit()}
						</Button>
					</Show>
					<Show when={t().canDelete}>
						<ConfirmButton
							label={m.trips_delete()}
							question={m.trips_delete_question({ name: t().title })}
							destructive
							size="icon"
							onConfirm={remove}
						>
							<Icon name="trash" size={16} />
						</ConfirmButton>
					</Show>
				</div>
			</PageHeader>

			<Show when={t().notes}>
				<p class="pre-line trip-notes">{t().notes}</p>
			</Show>

			<div class="trip-layout" classList={{ 'trip-layout-mapped': t().stops.length > 0 }}>
				<Show when={t().stops.length}>
					<div class="trip-map">
						{/* The initial view is read once: other stops, another map that fits them. */}
						<Show
							when={route()
								.map((r) => r.id)
								.join()}
							keyed
						>
							{(_stops) => (
								<SiteMap
									route={route()}
									view="fit"
									selectedId={selected()}
									onSelect={(id) => {
										setSelected(id)
										const stop = document.getElementById(`stop-${id}`)
										stop?.scrollIntoView({ block: 'nearest' })
										stop?.focus({ preventScroll: true })
									}}
								/>
							)}
						</Show>
					</div>
				</Show>
				<section class="stack gap-3" aria-labelledby="trip-stops">
					<h2 id="trip-stops" class="sr-only">
						{m.trips_stops()}
					</h2>
					<Show when={!t().stops.length}>
						<p class="hint">{m.trips_stops_empty()}</p>
					</Show>
					<ol class="stack gap-0 divided">
						<For each={t().stops}>
							{(stop, i) => (
								<Stop stop={stop} number={i() + 1} showDate={severalDays()} />
							)}
						</For>
					</ol>
					<Show when={t().canEdit}>
						<Button
							variant="outline"
							class="self-start"
							onClick={() => setAdding(true)}
						>
							<Icon name="plus" size={16} />
							{m.trips_stop_add()}
						</Button>
					</Show>
				</section>
			</div>

			<TripDialog open={editing()} onClose={() => setEditing(false)} trip={t()} />
			<VisitDialog
				open={adding()}
				onClose={() => setAdding(false)}
				trip={{ id: t().id, startedOn: t().startedOn }}
			/>
		</article>
	)
}
