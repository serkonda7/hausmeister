import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { ItemTypeSummary } from 'backend/src/item-types/service'
import type { TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { trackingLabel } from '~/components/item-types/type-editor'
import { buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '~/components/ui/card'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import { guardSection } from '~/lib/admin-sections'
import { typeIconName } from '~/lib/item-types/icons'
import { itemTypesQuery } from '~/lib/item-types/queries'

export const Route = createFileRoute('/_authed/admin/types/')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/types'),
	loader: ({ context }) => context.queryClient.ensureQueryData(itemTypesQuery()),
	head: () => ({ meta: [{ title: `${m.types_title()} · ${m.app_name()}` }] }),
	component: TypesPage,
})

type TypeNode = TreeNode<ItemTypeSummary>

// Keep the path to each match so equally named subtypes stay distinguishable.
function matchingTypes(nodes: TypeNode[], term: string): TypeNode[] {
	if (!term) return nodes
	return nodes.flatMap((node) => {
		const children = matchingTypes(node.children, term)
		return children.length || node.name.toLowerCase().includes(term)
			? [{ ...node, children }]
			: []
	})
}

function TypesPage() {
	const ctx = Route.useRouteContext()
	const types = useQuery(() => itemTypesQuery())
	const [search, setSearch] = createSignal('')
	const results = createMemo(() => matchingTypes(types.data ?? [], search().trim().toLowerCase()))
	const canCreate = () => ctx().user.role !== 'guest'
	return (
		<Card>
			<CardHeader class="split align-start gap-3">
				<div class="stack gap-1">
					<h1 class="page-title">{m.types_title()}</h1>
					<CardDescription>{m.types_intro()}</CardDescription>
				</div>
				<Show when={canCreate()}>
					<Link to="/admin/types/new" class={buttonVariants()}>
						<Icon name="plus" size={18} /> {m.types_new()}
					</Link>
				</Show>
			</CardHeader>
			<CardContent class="stack gap-2">
				<Show when={types.data?.length} fallback={<p class="hint">{m.types_empty()}</p>}>
					<SearchBar
						class="full-width"
						value={search()}
						onInput={setSearch}
						ariaLabel={m.types_search()}
						placeholder={m.types_search()}
					/>
					<Show
						when={results().length}
						fallback={
							<p role="status" class="hint">
								{m.common_no_matches()}
							</p>
						}
					>
						<table class="type-table">
							<thead class="hint">
								<tr>
									<th scope="col">{m.types_name()}</th>
									<th scope="col" title={m.types_own_fields()}>
										<Icon name="list" size={18} />
										<span>{m.types_own_fields()}</span>
									</th>
									<Show when={results()[0]?.itemCount !== null}>
										<th scope="col" title={m.labels_items()}>
											<Icon name="box" size={18} />
											<span>{m.labels_items()}</span>
										</th>
									</Show>
									<Show when={canCreate()}>
										<th scope="col">
											<span class="sr-only">{m.types_new()}</span>
										</th>
									</Show>
								</tr>
							</thead>
							<tbody>
								<TypeRows nodes={results()} canCreate={canCreate()} depth={0} />
							</tbody>
						</table>
					</Show>
				</Show>
			</CardContent>
		</Card>
	)
}

function TypeRows(props: { nodes: TypeNode[]; canCreate: boolean; depth: number }) {
	return (
		<For each={props.nodes}>
			{(n) => (
				<>
					<tr class="type-row">
						<th scope="row">
							<div class="row gap-0">
								<For each={Array.from({ length: props.depth }, (_, i) => i)}>
									{() => <span class="type-indent" />}
								</For>
								<Link
									to="/admin/types/$typeId"
									params={{ typeId: n.id }}
									class="type-link grow row gap-2 focus-ring"
								>
									<span class="type-symbol">
										<Icon name={typeIconName(n.icon)} size={18} />
									</span>
									<span class="grow cluster gap-1">
										<span class="medium break">{n.name}</span>
										<Show when={n.archivedAt}>
											<Pill variant="neutral">
												{m.types_archived_badge()}
											</Pill>
										</Show>
										<Show when={n.tracking === 'stock'}>
											<Pill variant="neutral">
												{trackingLabel(n.tracking)}
											</Pill>
										</Show>
									</span>
								</Link>
							</div>
						</th>
						<td>{n.fieldCount}</td>
						<Show when={n.itemCount !== null}>
							<td class="type-items">
								<Link
									to="/items"
									search={{ type: n.id }}
									class="link focus-ring"
									title={m.items_filter_type_hint()}
									aria-label={m.types_show_items({
										name: n.name,
										count: String(n.itemCount),
									})}
								>
									{n.itemCount}
								</Link>
							</td>
						</Show>
						<Show when={props.canCreate}>
							<td>
								<Link
									to="/admin/types/new"
									search={{ parent: n.id }}
									class={buttonVariants({ variant: 'ghost', size: 'icon' })}
									aria-label={m.types_subtype_of({ name: n.name })}
									title={m.types_subtype_of({ name: n.name })}
								>
									<Icon name="plus" size={18} />
								</Link>
							</td>
						</Show>
					</tr>
					<Show when={n.children.length}>
						<TypeRows
							nodes={n.children}
							canCreate={props.canCreate}
							depth={props.depth + 1}
						/>
					</Show>
				</>
			)}
		</For>
	)
}
