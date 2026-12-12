import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { ItemTypeSummary } from 'backend/src/item-types/service'
import type { TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { trackingLabel } from '~/components/item-types/type-editor'
import { buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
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
		return children.length || node.name.toLowerCase().includes(term) || node.key.includes(term)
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
					<CardTitle>
						<h2>{m.types_title()}</h2>
					</CardTitle>
					<CardDescription>{m.types_intro()}</CardDescription>
				</div>
				<Show when={canCreate()}>
					<Link to="/admin/types/new" class={buttonVariants()}>
						<Icon name="plus" size={18} /> {m.types_new()}
					</Link>
				</Show>
			</CardHeader>
			<CardContent class="stack gap-4">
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
						<TypeTree nodes={results()} canCreate={canCreate()} />
					</Show>
				</Show>
			</CardContent>
		</Card>
	)
}

function TypeTree(props: { nodes: TypeNode[]; canCreate: boolean }) {
	return (
		<ul class="stack">
			<For each={props.nodes}>
				{(n) => (
					<li class="stack">
						<div class="type-row">
							<Link
								to="/admin/types/$typeId"
								params={{ typeId: n.id }}
								class="type-link grow row gap-3 focus-ring"
							>
								<span class="type-symbol">
									<Icon name={typeIconName(n.icon)} size={22} />
								</span>
								<span class="grow stack gap-1">
									<span class="cluster">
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
									<span class="hint">
										{m.types_fields_count({ count: String(n.fieldCount) })}
										<Show when={n.itemCount !== null}>
											{' · '}
											{m.types_items_count({ count: String(n.itemCount) })}
										</Show>
									</span>
								</span>
								<Icon name="chevron-right" size={18} />
							</Link>
							<Show when={props.canCreate}>
								<Link
									to="/admin/types/new"
									search={{ parent: n.id }}
									class={buttonVariants({ variant: 'ghost', size: 'icon' })}
									aria-label={m.types_subtype_of({ name: n.name })}
									title={m.types_subtype_of({ name: n.name })}
								>
									<Icon name="plus" size={18} />
								</Link>
							</Show>
						</div>
						<Show when={n.children.length}>
							<div class="type-children">
								<TypeTree nodes={n.children} canCreate={props.canCreate} />
							</div>
						</Show>
					</li>
				)}
			</For>
		</ul>
	)
}
