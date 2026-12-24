import { DataTable, type DataTableColumn } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import type { RoleRow } from 'backend/src/admin/roles'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { RoleDialog } from '~/components/admin/role-dialog'
import { UserTabs } from '~/components/admin/user-tabs'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Pill } from '~/components/ui/pill'
import { adminRolesQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { accessLabel, typeAccessLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { persistedTableWidths } from '~/lib/table-widths'

export const Route = createFileRoute('/_authed/admin/users/roles')({
	beforeLoad: ({ context }) => guardSection(context.user, '/admin/users'),
	loader: ({ context }) => context.queryClient.ensureQueryData(adminRolesQuery()),
	head: () => ({ meta: [{ title: `${m.roles_title()} · ${m.app_name()}` }] }),
	component: RolesPage,
})

/** What the role allows, in short; levels that allow nothing are left out. */
function rightLabels({ admin, rights: r }: RoleRow): string[] {
	if (admin) return [m.roles_all_rights()]
	const right = (area: string, level: string) => m.roles_right({ area, level })
	const out = [
		r.items !== 'none' && right(m.roles_items(), accessLabel(r.items)),
		r.map !== 'none' && right(m.map_access(), accessLabel(r.map)),
		r.types !== 'none' && right(m.roles_types(), typeAccessLabel(r.types)),
		r.lending && m.roles_lending_short(),
		r.tags && m.roles_tags_short(),
		r.links && m.roles_links_short(),
	].filter((l) => l !== false)
	return out.length ? out : [m.roles_no_rights()]
}

function RolesPage() {
	const qc = useQueryClient()
	const roles = useQuery(() => adminRolesQuery())
	const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
	const [dialog, setDialog] = createSignal<{ role?: RoleRow }>()

	const columns: DataTableColumn<RoleRow>[] = [
		{
			key: 'name',
			label: m.roles_name(),
			sortable: true,
			getValue: (r) => (
				<span class="stack gap-0 small">
					<span class="semibold break">{r.name}</span>
					<Show when={r.admin ? m.roles_admin_hint() : r.description}>
						{(text) => <span class="hint break">{text()}</span>}
					</Show>
				</span>
			),
		},
		{
			key: 'rights',
			label: m.roles_rights(),
			getValue: (r) => (
				<span class="role-rights">
					<For each={rightLabels(r)}>
						{(label) => <Pill variant="neutral">{label}</Pill>}
					</For>
				</span>
			),
		},
		{
			key: 'userCount',
			label: m.admin_nav_users(),
			sortable: true,
			getValue: (r) => (
				<span class="user-activity">
					<span class="activity-label">{m.admin_nav_users()} · </span>
					{r.userCount}
					<Show when={r.inviteCount}>
						<span class="hint">
							{' '}
							· {m.roles_open_invites({ count: r.inviteCount })}
						</span>
					</Show>
				</span>
			),
		},
	]
	return (
		<div class="stack gap-4">
			<header class="page-header split users-header">
				<h1 class="page-title row">
					{m.roles_title()} <Pill variant="neutral">{roles.data?.length}</Pill>
				</h1>
				<Button onClick={() => setDialog({})}>
					<Icon name="plus" size={18} />
					{m.roles_add()}
				</Button>
			</header>
			<UserTabs />
			<DataTable
				class="admin-table users-table roles-table"
				{...persistedTableWidths('admin.roles')}
				rows={() => roles.data ?? []}
				columns={columns}
				getRowId={(r) => r.id}
				actionsLabel={m.item_actions()}
				rowActions={(r) => (
					<Show when={!r.admin}>
						<div class="row gap-1">
							<Button
								variant="ghost"
								size="icon"
								title={m.roles_edit()}
								aria-label={m.roles_edit_named({ name: r.name })}
								onClick={() => setDialog({ role: r })}
							>
								<Icon name="pencil" />
							</Button>
							<Show
								when={!r.userCount && !r.inviteCount}
								fallback={
									<Button
										variant="ghost"
										size="icon"
										title={m.roles_delete_in_use()}
										aria-label={`${m.roles_delete_named({ name: r.name })}: ${m.roles_delete_in_use()}`}
										disabled
									>
										<Icon name="trash" />
									</Button>
								}
							>
								<ConfirmButton
									variant="ghost"
									size="icon"
									ariaLabel={m.roles_delete_named({ name: r.name })}
									label={m.roles_delete()}
									question={m.roles_delete_confirm({ name: r.name })}
									destructive
									onConfirm={async () => {
										await runAction(() => rpc.admin.deleteRole({ id: r.id }), {
											success: m.roles_deleted(),
										})
										await refresh()
									}}
								>
									<Icon name="trash" />
								</ConfirmButton>
							</Show>
						</div>
					</Show>
				)}
			/>
			<Show when={dialog()} keyed>
				{(d) => (
					<RoleDialog
						role={d.role}
						onClose={() => setDialog(undefined)}
						refresh={refresh}
					/>
				)}
			</Show>
		</div>
	)
}
