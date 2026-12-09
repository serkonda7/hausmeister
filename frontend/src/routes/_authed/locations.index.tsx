// Locations: the whole tree (House → Garage → Shelf 2) with visible item
// counts. Guests see only the locations of items shared with them.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { CreateLocationForm } from '~/components/locations/location-forms'
import { LocationTree } from '~/components/locations/location-tree'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Pill } from '~/components/ui/pill'
import { itemFacetsQuery, locationsQuery } from '~/lib/items/queries'

export const Route = createFileRoute('/_authed/locations/')({
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(locationsQuery()),
			// `unplacedCount`: items with neither a location nor a container.
			context.queryClient.ensureQueryData(itemFacetsQuery({})),
		]),
	head: () => ({ meta: [{ title: `${m.nav_locations()} · ${m.app_name()}` }] }),
	component: LocationsPage,
})

function LocationsPage() {
	const ctx = Route.useRouteContext()
	const tree = useQuery(() => locationsQuery())
	const facets = useQuery(() => itemFacetsQuery({}))
	const canWrite = () => ctx().user.role !== 'guest'
	return (
		<div class="stack gap-4">
			<h1 class="page-title">{m.nav_locations()}</h1>
			<Show when={facets.data?.unplacedCount}>
				{(n) => (
					<Link to="/items" search={{ unplaced: true }} class="unplaced-link focus-ring">
						<span>
							<span class="block medium">{m.locations_unplaced()}</span>
							<span class="block hint">{m.locations_unplaced_hint()}</span>
						</span>
						<Pill variant="neutral">{formatNumber(n())}</Pill>
					</Link>
				)}
			</Show>
			<Show
				when={(tree.data ?? []).length}
				fallback={
					<p class="empty-state">
						{canWrite() ? m.locations_empty() : m.locations_empty_guest()}
					</p>
				}
			>
				<Card>
					<CardContent class="pad-top">
						<p class="hint pad-bottom-sm">{m.locations_tree_hint()}</p>
						<LocationTree nodes={tree.data ?? []} label={m.nav_locations()} />
					</CardContent>
				</Card>
			</Show>
			<Show when={canWrite()}>
				<Card>
					<CardHeader>
						<CardTitle>
							<h2>{m.locations_new_top()}</h2>
						</CardTitle>
					</CardHeader>
					<CardContent>
						<CreateLocationForm parentId={null} idPrefix="loc-new" />
					</CardContent>
				</Card>
			</Show>
		</div>
	)
}
