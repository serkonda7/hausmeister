// Trips ("Ausflüge"): cards, newest first. Needs the map right.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { sitePhotoUrl } from 'shared/src/sites/constants'
import type { TripListRow } from 'shared/src/sites/types'
import { createSignal, For, Show } from 'solid-js'
import { ExploreNotFound } from '~/components/sites/not-found'
import { TripDialog } from '~/components/sites/trip-dialog'
import { tripDates } from '~/components/sites/trip-format'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { QueryStatus } from '~/components/ui/query-status'
import { actionErrorText } from '~/lib/run-action'
import { tripsQuery } from '~/lib/sites/queries'

export const Route = createFileRoute('/_authed/trips/')({
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: ({ context }) => context.queryClient.ensureQueryData(tripsQuery()),
	head: () => ({ meta: [{ title: `${m.nav_trips()} · ${m.app_name()}` }] }),
	notFoundComponent: () => <ExploreNotFound kind="trip" />,
	component: TripsPage,
})

function TripCard(props: { trip: TripListRow }) {
	const t = () => props.trip
	return (
		<li>
			<Link to="/trips/$tripId" params={{ tripId: t().id }} class="trip-card focus-ring">
				<Show
					when={t().coverPhotoId}
					fallback={
						<span class="trip-cover trip-cover-empty">
							<Icon name="route" size={32} />
						</span>
					}
				>
					{(id) => (
						<img
							class="trip-cover"
							src={sitePhotoUrl(id(), 'thumb')}
							alt=""
							loading="lazy"
						/>
					)}
				</Show>
				<span class="stack gap-1 trip-card-body">
					<span class="medium break">{t().title}</span>
					<span class="fine-print">{tripDates(t())}</span>
					<span class="fine-print">
						{[
							t().distanceKm != null &&
								m.trips_km({ km: formatNumber(t().distanceKm!, 1) }),
							m.trips_stops_count({ count: t().stopCount }),
						]
							.filter(Boolean)
							.join(' · ')}
					</span>
				</span>
			</Link>
		</li>
	)
}

function TripsPage() {
	const ctx = Route.useRouteContext()
	const q = useQuery(() => tripsQuery())
	const navigate = useNavigate()
	const [creating, setCreating] = createSignal(false)
	return (
		<div class="stack gap-4">
			<PageHeader title={m.nav_trips()}>
				<Show when={can(ctx().user, 'map.write')}>
					<Button onClick={() => setCreating(true)}>
						<Icon name="plus" size={16} />
						{m.trips_new()}
					</Button>
				</Show>
			</PageHeader>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={q.data?.length === 0 ? m.trips_empty() : undefined}
			/>
			<ul class="trip-grid">
				<For each={q.data}>{(trip) => <TripCard trip={trip} />}</For>
			</ul>
			<TripDialog
				open={creating()}
				onClose={() => setCreating(false)}
				onCreated={(id) => void navigate({ to: '/trips/$tripId', params: { tripId: id } })}
			/>
		</div>
	)
}
