// Locations: the whole tree (House → Garage → Shelf 2) with visible item
// counts. Guests see only the locations of items shared with them.

import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { formatNumber } from 'shared/src/format'
import type { LocationNode } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { CreateLocationForm } from '~/components/locations/location-forms'
import { LocationThumb } from '~/components/locations/location-thumb'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import { LOCATION_KIND_ICONS, locationKindLabel } from '~/lib/items/labels'
import { itemFacetsQuery, locationsQuery } from '~/lib/items/queries'
import { matchingTree } from '~/lib/matching-tree'
import { flag } from '~/lib/search-params'

export const Route = createFileRoute('/_authed/locations/')({
	validateSearch: (raw): { create?: true } => ({ create: flag(raw.create) }),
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
	const canWrite = () => can(ctx().user, 'items.write')
	const [search, setSearch] = createSignal('')
	const results = createMemo(() => matchingTree(tree.data ?? [], search()))
	const params = Route.useSearch()
	const navigate = Route.useNavigate()
	const [localCreation, setCreation] = createSignal<{ parent: LocationNode | null }>()
	const creation = createMemo(() =>
		canWrite() && params().create ? { parent: null } : localCreation(),
	)
	function closeCreation() {
		setCreation(undefined)
		if (params().create) void navigate({ search: {}, replace: true, resetScroll: false })
	}
	const create = (parent: LocationNode | null) => setCreation({ parent })
	return (
		<div class="stack gap-4">
			<PageHeader title={m.nav_locations()} description={m.locations_intro()}>
				<Show when={canWrite()}>
					<Button onClick={() => create(null)}>
						<Icon name="plus" size={18} /> {m.locations_new_top()}
					</Button>
				</Show>
			</PageHeader>
			<Show
				when={(tree.data ?? []).length}
				fallback={
					<p class="empty-state">
						{canWrite() ? m.locations_empty() : m.locations_empty_guest()}
					</p>
				}
			>
				<div class="stack gap-2">
					<SearchBar
						class="full-width"
						value={search()}
						onInput={setSearch}
						ariaLabel={m.locations_search()}
						placeholder={m.locations_search()}
					/>
					<Show
						when={results().length}
						fallback={
							<p class="hint" role="status">
								{m.common_no_matches()}
							</p>
						}
					>
						<table class="tree-table">
							<thead class="hint">
								<tr>
									<th scope="col">{m.locations_name()}</th>
									<th scope="col" title={m.locations_kind()}>
										<Icon name="map-pin" size={18} />
										<span>{m.locations_kind()}</span>
									</th>
									<th scope="col" title={m.locations_items_total()}>
										<Icon name="box" size={18} />
										<span>{m.locations_items_total()}</span>
									</th>
									<Show when={canWrite()}>
										<th scope="col">
											<span class="sr-only">{m.locations_new_top()}</span>
										</th>
									</Show>
								</tr>
							</thead>
							<tbody>
								<LocationRows
									nodes={results()}
									onCreate={canWrite() ? create : undefined}
								/>
							</tbody>
						</table>
					</Show>
				</div>
			</Show>
			<Show when={facets.data?.unplacedCount}>
				{(n) => (
					<Link to="/items" search={{ unplaced: true }} class="unplaced-link focus-ring">
						<span class="medium">{m.locations_unplaced()}</span>
						<Pill variant="neutral">{formatNumber(n())}</Pill>
					</Link>
				)}
			</Show>
			<Show when={creation()} keyed>
				{({ parent }) => (
					<CreateLocationForm
						title={
							parent
								? m.locations_subplace_of({ name: parent.name })
								: m.locations_new_top()
						}
						parentId={parent?.id ?? null}
						idPrefix="loc-new"
						onCancel={closeCreation}
						onCreated={() => {
							closeCreation()
							setSearch('')
						}}
					/>
				)}
			</Show>
		</div>
	)
}

function LocationRows(props: { nodes: LocationNode[]; onCreate?: (node: LocationNode) => void }) {
	return (
		<For each={props.nodes}>
			{(n) => (
				<>
					<tr class="tree-row">
						<th scope="row">
							<div class="row gap-0">
								<For each={Array.from({ length: n.depth }, (_, i) => i)}>
									{() => <span class="tree-indent" />}
								</For>
								<Link
									to="/locations/$locationId"
									params={{ locationId: n.id }}
									class="tree-link grow row gap-2 focus-ring"
								>
									<span class="tree-symbol">
										<Icon name={LOCATION_KIND_ICONS[n.kind]} size={18} />
									</span>
									<span class="grow medium tree-name">{n.name}</span>
									<Show when={n.coverPhotoId}>
										{(id) => <LocationThumb photoId={id()} />}
									</Show>
								</Link>
							</div>
						</th>
						<td>{locationKindLabel(n.kind)}</td>
						<td class="tree-items">
							<Link
								to="/items"
								search={{ loc: n.id }}
								class="link focus-ring"
								aria-label={m.locations_show_items({
									name: n.name,
									count: formatNumber(n.totalCount),
								})}
							>
								{formatNumber(n.totalCount)}
							</Link>
						</td>
						<Show when={props.onCreate}>
							<td>
								<Button
									variant="ghost"
									size="icon"
									onClick={() => props.onCreate?.(n)}
									aria-label={m.locations_subplace_of({ name: n.name })}
									title={m.locations_subplace_of({ name: n.name })}
								>
									<Icon name="plus" size={18} />
								</Button>
							</td>
						</Show>
					</tr>
					<Show when={n.children.length}>
						<LocationRows nodes={n.children} onCreate={props.onCreate} />
					</Show>
				</>
			)}
		</For>
	)
}
