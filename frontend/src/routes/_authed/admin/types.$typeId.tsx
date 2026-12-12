import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Match, Show, Switch } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { TypeEditor } from '~/components/item-types/type-editor'
import { buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { showToast } from '~/components/ui/toast'
import { guardSection } from '~/lib/admin-sections'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { typeIconName } from '~/lib/item-types/icons'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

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
	const ctx = Route.useRouteContext()
	const navigate = useNavigate()
	const qc = useQueryClient()
	const type = useQuery(() => itemTypeQuery(params().typeId))
	const types = useQuery(() => itemTypesQuery())
	const refresh = () => qc.invalidateQueries({ queryKey: ['item-types'] })

	async function act(fn: () => Promise<unknown>, success: string, after?: () => void) {
		const ok = await runAction(
			async () => {
				await fn()
				return true
			},
			{
				success,
				onError: (err) => {
					showToast({ title: itemTypeErrorMessage(err), variant: 'error' })
					return true
				},
			},
		)
		if (ok) {
			after?.()
			await refresh()
		}
	}

	return (
		<Show when={types.data && type.data?.id} keyed>
			{(typeId) => {
				const t = () => type.data!
				return (
					<div class="stack gap-4">
						<div class="cluster">
							<h2 class="section-title break">
								<Icon name={typeIconName(t().icon)} class="icon-inline" />
								{t().name}
							</h2>
							<Show when={t().archivedAt}>
								<Pill variant="neutral">{m.types_archived_badge()}</Pill>
							</Show>
							<Show when={ctx().user.role !== 'guest'}>
								<Link
									class={buttonVariants({ variant: 'outline', size: 'sm' })}
									to="/admin/types/new"
									search={{ parent: t().id }}
								>
									<Icon name="plus" size={16} /> {m.types_subtype()}
								</Link>
							</Show>
						</div>

						<Switch>
							<Match when={t().editBlock === 'guest'}>
								<p class="note">{m.types_readonly_guest()}</p>
							</Match>
							<Match when={t().editBlock === 'not_creator'}>
								<p class="note">{m.types_readonly_not_creator()}</p>
							</Match>
							<Match when={t().editBlock === 'in_use_by_others'}>
								<p class="note">{m.types_readonly_in_use()}</p>
							</Match>
						</Switch>

						<TypeEditor
							mode="edit"
							typeId={typeId}
							tree={types.data!}
							readOnly={!t().canEdit}
							initial={{
								key: t().key,
								name: t().name,
								icon: t().icon,
								tracking: t().tracking,
								parentId: t().parentId,
								fields: t().fields,
							}}
							onSaved={() => {}}
						/>
						<Show when={t().canEdit}>
							<details class="type-disclosure">
								<summary>{m.types_manage()}</summary>
								<div class="cluster">
									<ConfirmButton
										label={
											t().archivedAt ? m.types_unarchive() : m.types_archive()
										}
										question={
											t().archivedAt
												? m.types_restore_hint()
												: m.types_archive_hint()
										}
										onConfirm={() =>
											act(
												() =>
													rpc.itemTypes.archive({
														id: t().id,
														archived: !t().archivedAt,
													}),
												t().archivedAt
													? m.types_unarchived()
													: m.types_archived(),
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
												() => rpc.itemTypes.delete({ id: t().id }),
												m.types_deleted(),
												() =>
													navigate({
														to: '/admin/types',
														ignoreBlocker: true,
													}),
											)
										}
									/>
								</div>
							</details>
						</Show>
					</div>
				)
			}}
		</Show>
	)
}
