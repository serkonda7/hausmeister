import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import type { ItemTypeSummary } from 'backend/src/item-types/service'
import { typeIconGlyph } from 'shared/src/item-types/icons'
import type { TreeNode } from 'shared/src/item-types/tree'
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { trackingLabel } from '~/components/item-types/type-editor'
import { buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { Pill } from '~/components/ui/pill'
import { guardSection } from '~/lib/admin-sections'
import { itemTypesQuery } from '~/lib/item-types/queries'

export const Route = createFileRoute('/_authed/admin/types/')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/types'),
	loader: ({ context }) => context.queryClient.ensureQueryData(itemTypesQuery()),
	head: () => ({ meta: [{ title: `${m.types_title()} · ${m.app_name()}` }] }),
	component: TypesPage,
})

function TypesPage() {
	const ctx = Route.useRouteContext()
	const types = useQuery(() => itemTypesQuery())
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
						+ {m.types_new()}
					</Link>
				</Show>
			</CardHeader>
			<CardContent>
				<Show when={types.data?.length} fallback={<p class="hint">{m.types_empty()}</p>}>
					<TypeTree nodes={types.data ?? []} />
				</Show>
			</CardContent>
		</Card>
	)
}

function TypeTree(props: { nodes: TreeNode<ItemTypeSummary>[] }) {
	return (
		<ul class="stack">
			<For each={props.nodes}>
				{(n) => (
					<li class="stack">
						<Link
							to="/admin/types/$typeId"
							params={{ typeId: n.id }}
							class="type-row focus-ring"
						>
							<span aria-hidden="true" class="text-2xl">
								{typeIconGlyph(n.icon)}
							</span>
							<span class="medium">{n.name}</span>
							<span class="cluster gap-1">
								<Show when={n.archivedAt}>
									<Pill variant="neutral">{m.types_archived_badge()}</Pill>
								</Show>
								<Show when={n.tracking === 'stock'}>
									<Pill variant="neutral">{trackingLabel(n.tracking)}</Pill>
								</Show>
							</span>
							<span class="push-right hint">
								{m.types_fields_count({ count: String(n.fieldCount) })}
								<Show when={n.itemCount !== null}>
									{' · '}
									{m.types_items_count({ count: String(n.itemCount) })}
								</Show>
							</span>
						</Link>
						<Show when={n.children.length}>
							<div class="type-children">
								<TypeTree nodes={n.children} />
							</div>
						</Show>
					</li>
				)}
			</For>
		</ul>
	)
}
