// One location: breadcrumbs, kind, short code, notes, sub-locations, the
// items placed directly here (same list components and search function as
// /items), and create / edit / move / delete for those who may.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import type { SearchItemsInput } from 'shared/src/items/inputs'
import type { LocationDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { formatShortCode } from 'shared/src/short-code'
import { For, Show } from 'solid-js'
import { ItemResults } from '~/components/items/item-card'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import {
	CreateLocationForm,
	DeleteLocationButton,
	EditLocationDialog,
	MoveLocationDialog,
} from '~/components/locations/location-forms'
import { LocationPhotos } from '~/components/locations/location-photos'
import { LocationTree } from '~/components/locations/location-tree'
import { BreadcrumbItem, Breadcrumbs } from '~/components/ui/breadcrumbs'
import { buttonVariants } from '~/components/ui/button'
import { Icon, iconOf } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { LOCATION_KIND_ICONS, locationKindLabel } from '~/lib/items/labels'
import { itemListQuery, locationQuery } from '~/lib/items/queries'

const contentsInput = (locationId: string): SearchItemsInput => ({
	locationId,
	locationScope: 'direct',
	sort: 'name_asc',
})

export const Route = createFileRoute('/_authed/locations/$locationId')({
	loader: async ({ context, params }) => {
		if (params.locationId.length > 64) throw notFound()
		// The contents list renders with the page; fetch it alongside the location.
		void context.queryClient.prefetchInfiniteQuery(
			itemListQuery(contentsInput(params.locationId)),
		)
		try {
			const d = await context.queryClient.ensureQueryData(locationQuery(params.locationId))
			return { name: d.name }
		} catch (err) {
			if (isMissing(err, ['LOCATION_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.name ?? m.nav_locations()} · ${m.app_name()}` }],
	}),
	notFoundComponent: () => <NotFoundCard kind="location" />,
	component: LocationPage,
})

function LocationPage() {
	const params = Route.useParams()
	const q = useQuery(() => locationQuery(params().locationId))
	return (
		<Show
			when={q.data}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="location" />
				</Show>
			}
		>
			{(d) => <LocationView loc={d()} />}
		</Show>
	)
}

function LocationView(props: { loc: LocationDetail }) {
	const ctx = Route.useRouteContext()
	const l = () => props.loc
	return (
		<div class="stack gap-4">
			<Breadcrumbs class="small">
				<BreadcrumbItem first>
					<Link to="/locations" class="link">
						{m.nav_locations()}
					</Link>
				</BreadcrumbItem>
				<For each={l().path}>
					{(p) => (
						<BreadcrumbItem>
							<Link
								to="/locations/$locationId"
								params={{ locationId: p.id }}
								class="break link"
							>
								{p.name}
							</Link>
						</BreadcrumbItem>
					)}
				</For>
				<BreadcrumbItem current>{l().name}</BreadcrumbItem>
			</Breadcrumbs>

			<header class="page-header stack">
				<h1 class="break page-title">{l().name}</h1>
				<div class="cluster small">
					<Show when={l().kind}>
						{(k) => (
							<Pill variant="neutral" icon={iconOf(LOCATION_KIND_ICONS[k()])}>
								{locationKindLabel(k())}
							</Pill>
						)}
					</Show>
					<Show when={l().shortCode}>
						<span class="mono muted short-code" data-testid="location-short-code">
							<span class="sr-only">{m.item_short_code()}: </span>
							{formatShortCode(l().shortCode ?? '')}
						</span>
						<Link
							to="/labels"
							search={{
								location: [
									l().id,
									...l()
										.children.filter((c) => c.shortCode)
										.map((c) => c.id),
								],
							}}
							class="link"
						>
							{l().children.length
								? m.labels_print_location_tree()
								: m.labels_print_one()}
						</Link>
					</Show>
					<span class="muted">
						{m.locations_counts({
							here: formatNumber(l().itemCount),
							total: formatNumber(l().totalCount),
						})}
					</span>
				</div>
				<Show when={l().notes}>
					<p class="pre-line">{l().notes}</p>
				</Show>
			</header>

			<div class="cluster">
				<Show when={can(ctx().user, 'items.write')}>
					<Link
						to="/items/new"
						search={{ loc: l().id }}
						class={buttonVariants({ variant: 'default' })}
					>
						<Icon name="plus" size={18} /> {m.locations_add_item_here()}
					</Link>
					<Link
						to="/items/place"
						search={{ loc: l().id }}
						class={buttonVariants({ variant: 'outline' })}
					>
						<Icon name="scan" size={18} /> {m.place_scan_here()}
					</Link>
				</Show>
				<Show when={l().canEdit}>
					<EditLocationDialog location={l()} />
					<MoveLocationDialog location={l()} />
				</Show>
				<DeleteLocationButton location={l()} isAdmin={ctx().user.admin} />
			</div>

			{/* Keyed: viewer and upload queue belong to one location. */}
			<Show when={l().id} keyed>
				{(_id) => <LocationPhotos location={l()} />}
			</Show>

			<section class="page-section" aria-labelledby="loc-children">
				<h2 id="loc-children" class="section-title">
					{m.locations_children()}
				</h2>
				<Show
					when={l().children.length}
					fallback={<p class="hint">{m.locations_no_children()}</p>}
				>
					<LocationTree nodes={l().children} label={m.locations_children()} />
				</Show>
				<Show when={l().canEdit}>
					<CreateLocationForm parentId={l().id} idPrefix="loc-child" />
				</Show>
			</section>

			<section class="page-section" aria-labelledby="loc-items">
				<div class="cluster">
					<h2 id="loc-items" class="push-left section-title">
						{m.locations_items_here()}
					</h2>
					<Show when={l().totalCount > l().itemCount || l().children.length}>
						<Link to="/items" search={{ loc: l().id }} class="link small">
							{m.locations_items_all({ count: formatNumber(l().totalCount) })}
						</Link>
					</Show>
				</div>
				<ItemResults
					input={contentsInput(l().id)}
					view="list"
					selectable
					label={m.locations_items_in({ name: l().name })}
					empty={<p class="hint">{m.locations_items_empty()}</p>}
				/>
			</section>
		</div>
	)
}
