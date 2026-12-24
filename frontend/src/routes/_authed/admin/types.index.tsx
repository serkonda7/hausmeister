import { DataTable, type DataTableColumn, type DataTableSort } from '@serkonda7/solid-components'
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { ItemTypeSummary } from 'backend/src/item-types/service'
import type { TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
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
import { persistedTableWidths } from '~/lib/table-widths'

export const Route = createFileRoute('/_authed/admin/types/')({
	beforeLoad: ({ context }) => guardSection(context.user, '/admin/types'),
	loader: ({ context }) => context.queryClient.ensureQueryData(itemTypesQuery()),
	head: () => ({ meta: [{ title: `${m.types_title()} · ${m.app_name()}` }] }),
	component: TypesPage,
})

type TypeNode = TreeNode<ItemTypeSummary>

type TypeRow = { node: TypeNode; depth: number }
const byName = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })

// Sort siblings before flattening so descendants stay with their parent.
function typeRows(nodes: TypeNode[], sort?: DataTableSort, depth = 0): TypeRow[] {
	const ordered = sort
		? [...nodes].sort((a, b) => {
				const diff =
					sort.key === 'fieldCount'
						? a.fieldCount - b.fieldCount
						: sort.key === 'itemCount'
							? (a.itemCount ?? 0) - (b.itemCount ?? 0)
							: byName.compare(a.name, b.name)
				return (sort.direction === 'asc' ? diff : -diff) || byName.compare(a.name, b.name)
			})
		: nodes
	return ordered.flatMap((node) => [{ node, depth }, ...typeRows(node.children, sort, depth + 1)])
}

function TypesPage() {
	const ctx = Route.useRouteContext()
	const types = useQuery(() => itemTypesQuery())
	const [search, setSearch] = createSignal('')
	const results = createMemo(() => matchingTree(types.data ?? [], search().trim().toLowerCase()))
	const canCreate = () => can(ctx().user, 'types.create')

	const [sort, setSort] = createSignal<DataTableSort | undefined>({
		key: 'name',
		direction: 'asc',
	})
	const rows = createMemo(() => typeRows(results(), sort()))
	const total = createMemo(() => typeRows(types.data ?? []).length)
	const columns = createMemo(() => {
		const cols: DataTableColumn<TypeRow>[] = [
			{
				key: 'name',
				label: m.types_name(),
				sortable: true,
				class: 'type-name',
				getValue: ({ node: n, depth }) => (
					<div class="row gap-0">
						<For each={Array.from({ length: depth }, (_, i) => i)}>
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
								title={n.createdBy === null ? m.types_builtin_badge() : undefined}
							>
								<TypeIcon name={n.icon} size={18} />
							</span>
							<span class="grow cluster gap-1">
								<span class="medium break">
									{n.name}
									<Show when={n.createdBy === null}>
										<span class="sr-only"> {m.types_builtin_badge()}</span>
									</Show>
								</span>
								<Show when={n.archivedAt}>
									<Pill variant="neutral">{m.types_archived_badge()}</Pill>
								</Show>
								<Show when={n.tracking === 'stock'}>
									<Pill variant="neutral">{trackingLabel(n.tracking)}</Pill>
								</Show>
							</span>
						</Link>
					</div>
				),
			},
			{
				key: 'fieldCount',
				label: m.types_own_fields(),
				ariaLabel: m.types_own_fields(),
				sortable: true,
				class: 'admin-items',
				header: () => (
					<span class="admin-count-heading">
						<Icon name="list" size={17} />
						<span>{m.types_own_fields()}</span>
					</span>
				),
				getValue: ({ node }) => node.fieldCount,
			},
		]
		if (types.data?.[0]?.itemCount != null)
			cols.push({
				key: 'itemCount',
				label: m.labels_items(),
				ariaLabel: m.labels_items(),
				sortable: true,
				class: 'admin-items',
				header: () => (
					<span class="admin-count-heading">
						<Icon name="box" size={17} />
						<span>{m.labels_items()}</span>
					</span>
				),
				getValue: ({ node: n }) => (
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
				),
			})
		return cols
	})
	return (
		<div class="stack gap-4">
			<header class="split">
				<div class="stack gap-1">
					<div class="row">
						<h1 class="page-title">{m.types_title()}</h1>
						<span class="admin-total">{total()}</span>
					</div>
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

					<DataTable
						class="admin-table"
						{...persistedTableWidths('admin.types')}
						rows={rows}
						columns={columns()}
						getRowId={({ node }) => node.id}
						sortKey={() => sort()?.key}
						sortDirection={() => sort()?.direction ?? 'asc'}
						onSortChange={setSort}
						emptyContent={
							<p role="status" class="hint">
								{m.common_no_matches()}
							</p>
						}
						actionsLabel={m.types_new()}
						rowActions={
							canCreate()
								? ({ node: n }) => (
										<Link
											to="/admin/types/new"
											search={{ parent: n.id }}
											class={buttonVariants({
												variant: 'ghost',
												size: 'icon',
											})}
											aria-label={m.types_subtype_of({ name: n.name })}
											title={m.types_subtype_of({ name: n.name })}
										>
											<Icon name="plus" size={18} />
										</Link>
									)
								: undefined
						}
					/>
				</Show>
			</div>
		</div>
	)
}
