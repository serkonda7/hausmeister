import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { TypeEditor } from '~/components/item-types/type-editor'
import { PageHeader } from '~/components/ui/page-header'
import { guardSection } from '~/lib/admin-sections'
import { itemTypesQuery } from '~/lib/item-types/queries'
import { id } from '~/lib/search-params'

export const Route = createFileRoute('/_authed/admin/types/new')({
	validateSearch: (raw: Record<string, unknown>): { parent?: string } => ({
		parent: id(raw.parent),
	}),
	beforeLoad: ({ context }) => {
		guardSection(context.user.role, '/admin/types')
		if (context.user.role === 'guest') throw notFound()
	},
	loader: ({ context }) => context.queryClient.ensureQueryData(itemTypesQuery()),
	head: () => ({ meta: [{ title: `${m.types_new_title()} · ${m.app_name()}` }] }),
	component: NewTypePage,
})

function NewTypePage() {
	const search = Route.useSearch()
	const navigate = useNavigate()
	const types = useQuery(() => itemTypesQuery())
	return (
		<div class="stack gap-4">
			<PageHeader title={m.types_new_title()} />
			<Show when={types.data}>
				{(tree) => (
					<TypeEditor
						mode="create"
						tree={tree()}
						initial={{
							name: '',
							icon: 'box',
							tracking: 'individual',
							parentId: search().parent ?? null,
							fields: [],
						}}
						onSaved={(id) =>
							navigate({ to: '/admin/types/$typeId', params: { typeId: id } })
						}
					/>
				)}
			</Show>
		</div>
	)
}
