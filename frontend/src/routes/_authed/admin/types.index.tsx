import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { ItemTypeSummary } from 'backend/src/item-types/service'
import type { TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { trackingLabel } from '~/components/item-types/type-editor'
import { TypeIcon } from '~/components/item-types/type-icon'
import { buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import { guardSection } from '~/lib/admin-sections'
import { itemTypesQuery } from '~/lib/item-types/queries'
import { matchingTree } from '~/lib/matching-tree'

export const Route = createFileRoute('/_authed/admin/types/')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/types'),
	loader: ({ context }) => context.queryClient.ensureQueryData(itemTypesQuery()),
	head: () => ({ meta: [{ title: `${m.types_title()} · ${m.app_name()}` }] }),
	component: TypesPage,
})

type TypeNode = TreeNode<ItemTypeSummary>

function TypesPage() {
	const ctx = Route.useRouteContext()
	const types = useQuery(() => itemTypesQuery())
	const [search, setSearch] = createSignal('')
	const results = createMemo(() => matchingTree(types.data ?? [], search().trim().toLowerCase()))
	const canCreate = () => ctx().user.role !== 'guest'
	return (
		<div class="stack gap-4">
			<header class="page-header split">
				<div class="stack gap-1">
					<h1 class="page-title">{m.types_title()}</h1>
					<p class="hint">{m.types_intro()}</p>
				</div>
				<Show when={canCreate()}>
					<Link to="/admin/types/new" class={buttonVariants()}>
						<Icon name="plus" size={18} /> {m.types_new()}
					</Link>
				</Show>
			</header>
			<div class="stack gap-2">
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
						<table class="tree-table">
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
			</div>
		</div>
	)
}

function TypeRows(props: { nodes: TypeNode[]; canCreate: boolean; depth: number }) {
	return (
		<For each={props.nodes}>
			{(n) => (
				<>
					<tr class="tree-row">
						<th scope="row">
							<div class="row gap-0">
								<For each={Array.from({ length: props.depth }, (_, i) => i)}>
									{() => <span class="tree-indent" />}
								</For>
								<Link
									to="/admin/types/$typeId"
									params={{ typeId: n.id }}
									class="tree-link grow row gap-2 focus-ring"
								>
									<span
										class="tree-symbol"
										classList={{ 'builtin-type': n.createdBy === null }}
										title={
											n.createdBy === null
												? m.types_builtin_badge()
												: undefined
										}
									>
										<TypeIcon name={n.icon} size={18} />
									</span>
									<span class="grow cluster gap-1">
										<span class="medium break">
											{n.name}
											<Show when={n.createdBy === null}>
												<span class="sr-only">
													{' '}
													{m.types_builtin_badge()}
												</span>
											</Show>
										</span>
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
							<td class="tree-items">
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
