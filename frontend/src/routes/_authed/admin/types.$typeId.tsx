import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, Match, Show, Switch } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { TypeEditor } from '~/components/item-types/type-editor'
import { TypeIcon } from '~/components/item-types/type-icon'
import { buttonVariants } from '~/components/ui/button'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { showToast } from '~/components/ui/toast'
import { guardSection } from '~/lib/admin-sections'
import { itemTypeErrorMessage } from '~/lib/item-types/errors'
import { itemTypeQuery, itemTypesQuery } from '~/lib/item-types/queries'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export const Route = createFileRoute('/_authed/admin/types/$typeId')({
	beforeLoad: ({ context }) => guardSection(context.user, '/admin/types'),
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
	const [confirming, setConfirming] = createSignal<'archive' | 'delete' | null>(null)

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
						<header class="page-header split">
							<div class="cluster grow">
								<h1 class="page-title break grow">
									<span
										classList={{ 'builtin-type': t().createdBy === null }}
										title={
											t().createdBy === null
												? m.types_builtin_badge()
												: undefined
										}
									>
										<TypeIcon name={t().icon} class="icon-inline" />
									</span>
									{t().name}
									<Show when={t().createdBy === null}>
										<span class="sr-only"> {m.types_builtin_badge()}</span>
									</Show>
								</h1>
								<Show when={t().archivedAt}>
									<Pill variant="neutral">{m.types_archived_badge()}</Pill>
								</Show>
							</div>
							<div class="cluster">
								<Show when={can(ctx().user, 'types.create')}>
									<Link
										class={buttonVariants({ variant: 'outline', size: 'sm' })}
										to="/admin/types/new"
										search={{ parent: t().id }}
									>
										<Icon name="plus" size={16} /> {m.types_subtype()}
									</Link>
								</Show>
								<Show when={t().canEdit}>
									<DropdownMenu>
										<DropdownMenuTrigger
											variant="ghost"
											size="icon"
											aria-label={m.types_manage()}
											title={m.types_manage()}
										>
											<Icon name="dots-vertical" />
										</DropdownMenuTrigger>
										<DropdownMenuContent>
											<DropdownMenuItem
												onSelect={() => setConfirming('archive')}
											>
												<Icon
													name={
														t().archivedAt ? 'archive-off' : 'archive'
													}
													size={16}
												/>
												{t().archivedAt
													? m.types_unarchive()
													: m.types_archive()}
											</DropdownMenuItem>
											<DropdownMenuItem
												class="type-menu-danger"
												onSelect={() => setConfirming('delete')}
											>
												<Icon name="trash" size={16} />
												{m.types_delete()}
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								</Show>
							</div>
						</header>

						<Switch>
							<Match when={t().editBlock === 'no_right'}>
								<p class="note">{m.types_readonly_no_right()}</p>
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
								name: t().name,
								icon: t().icon,
								tracking: t().tracking,
								parentId: t().parentId,
								fields: t().fields,
							}}
							onSaved={() => {}}
						/>
						<Show when={t().canEdit}>
							<ConfirmDialog
								open={confirming() === 'archive'}
								onClose={() => setConfirming(null)}
								label={t().archivedAt ? m.types_unarchive() : m.types_archive()}
								question={
									t().archivedAt ? m.types_restore_hint() : m.types_archive_hint()
								}
								onConfirm={() =>
									act(
										() =>
											rpc.itemTypes.archive({
												id: t().id,
												archived: !t().archivedAt,
											}),
										t().archivedAt ? m.types_unarchived() : m.types_archived(),
									)
								}
							/>
							<ConfirmDialog
								open={confirming() === 'delete'}
								onClose={() => setConfirming(null)}
								label={m.types_delete()}
								question={m.types_delete_body()}
								destructive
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
						</Show>
					</div>
				)
			}}
		</Show>
	)
}
