import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/solid-router'
import { archiveItemTypeFn, deleteItemTypeFn } from 'backend/src/item-types/functions'
import { typeIconGlyph } from 'shared/src/item-types/icons'
import { m } from 'shared/src/paraglide/messages'
import { Match, Show, Switch } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { TypeEditor } from '~/components/item-types/type-editor'
import { buttonVariants } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'
import { showToast } from '~/components/ui/toast'
import { guardSection } from '~/lib/admin-sections'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'

export const Route = createFileRoute('/_authed/admin/types/$typeId')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/types'),
	loader: ({ context, params }) =>
		Promise.all([
			context.queryClient.ensureQueryData(itemTypeQuery(params.typeId)),
			context.queryClient.ensureQueryData(itemTypesQuery()),
		]),
	head: () => ({ meta: [{ title: `${m.types_title()} · ${m.app_name()}` }] }),
	component: EditTypePage,
})

function EditTypePage() {
	const params = Route.useParams()
	const navigate = useNavigate()
	const qc = useQueryClient()
	const type = useQuery(() => itemTypeQuery(params().typeId))
	const types = useQuery(() => itemTypesQuery())
	const refresh = () => qc.invalidateQueries({ queryKey: ['item-types'] })

	async function act(fn: () => Promise<unknown>, success: string, after?: () => void) {
		try {
			await fn()
			showToast({ title: success, variant: 'success' })
			after?.()
			await refresh()
		} catch (err) {
			showToast({ title: itemTypeErrorMessage(err), variant: 'error' })
		}
	}

	return (
		<Show when={type.data && types.data ? { t: type.data, tree: types.data } : undefined} keyed>
			{({ t, tree }) => (
				<div class="stack gap-4">
					<div class="cluster">
						<h2 class="section-title">
							<span aria-hidden="true">{typeIconGlyph(t.icon)} </span>
							{t.name}
						</h2>
						<Show when={t.archivedAt}>
							<Pill variant="neutral">{m.types_archived_badge()}</Pill>
						</Show>
						<Link to="/admin/types" class="push-right link small">
							{m.types_back()}
						</Link>
					</div>

					<Switch>
						<Match when={t.editBlock === 'guest'}>
							<p class="note">{m.types_readonly_guest()}</p>
						</Match>
						<Match when={t.editBlock === 'not_creator'}>
							<p class="note">{m.types_readonly_not_creator()}</p>
						</Match>
						<Match when={t.editBlock === 'in_use_by_others'}>
							<p class="note">{m.types_readonly_in_use()}</p>
						</Match>
					</Switch>

					<Show when={t.canEdit}>
						<div class="cluster">
							<Link
								class={buttonVariants({ variant: 'outline', size: 'sm' })}
								to="/admin/types/new"
								search={{ parent: t.id }}
							>
								+ {m.types_new()}
							</Link>
							<ConfirmButton
								label={t.archivedAt ? m.types_unarchive() : m.types_archive()}
								question={m.types_archive_hint()}
								onConfirm={() =>
									act(
										() =>
											archiveItemTypeFn({
												data: { id: t.id, archived: !t.archivedAt },
											}),
										t.archivedAt ? m.types_unarchived() : m.types_archived(),
									)
								}
							/>
							<ConfirmButton
								label={m.types_delete()}
								question={m.types_delete_body()}
								destructive
								variant="destructive"
								onConfirm={() =>
									act(
										() => deleteItemTypeFn({ data: { id: t.id } }),
										m.types_deleted(),
										() => navigate({ to: '/admin/types' }),
									)
								}
							/>
						</div>
					</Show>

					<TypeEditor
						mode="edit"
						typeId={t.id}
						tree={tree}
						readOnly={!t.canEdit}
						initial={{
							key: t.key,
							name: t.name,
							icon: t.icon,
							tracking: t.tracking,
							parentId: t.parentId,
							fields: t.fields,
						}}
						onSaved={() => {}}
					/>
				</div>
			)}
		</Show>
	)
}
