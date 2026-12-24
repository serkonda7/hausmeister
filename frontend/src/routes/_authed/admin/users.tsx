import { DataTable, type DataTableColumn, SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import type { AdminUserRow } from 'backend/src/admin/users'
import type { MapAccess, Role } from 'backend/src/authz/ctx'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { formatDate } from 'shared/src/format'
import { itemsErrorText } from 'shared/src/items/errors'
import type { ReassignItemsInput } from 'shared/src/items/inputs'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, Show } from 'solid-js'
import { InviteButton, PendingInvites } from '~/components/admin/invites'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import { showToast } from '~/components/ui/toast'
import { useFormChanges, useUnsavedChanges } from '~/components/unsaved-changes'
import { adminInvitesQuery, adminUsersQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { mapAccessLabel, roleLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { persistedTableWidths } from '~/lib/table-widths'

const RoleIcon = iconOf('user-circle')
const Key = iconOf('key')
const Transfer = iconOf('arrows-exchange')
const Disable = iconOf('user-off')
const Enable = iconOf('user-check')
const ROLES: Role[] = ['admin', 'member', 'guest']
const MAP_ACCESS: MapAccess[] = ['none', 'read', 'write']

export const Route = createFileRoute('/_authed/admin/users')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/users'),
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(adminUsersQuery()),
			context.queryClient.ensureQueryData(adminInvitesQuery()),
		]),
	head: () => ({ meta: [{ title: `${m.admin_nav_users()} · ${m.app_name()}` }] }),
	component: UsersPage,
})

function UsersPage() {
	const ctx = Route.useRouteContext()
	const qc = useQueryClient()
	const users = useQuery(() => adminUsersQuery())
	const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
	const [resetFor, setResetFor] = createSignal<AdminUserRow | null>(null)
	const [reassignFor, setReassignFor] = createSignal<AdminUserRow | null>(null)

	async function changeRole(u: AdminUserRow, role: Role) {
		await runAction(
			async () => {
				await rpc.admin.changeRole({ userId: u.id, role })
				return true
			},
			{ success: m.admin_users_role_changed({ name: u.displayName }) },
		)
		await refresh()
	}

	async function changeMapAccess(u: AdminUserRow, mapAccess: MapAccess) {
		await runAction(
			async () => {
				await rpc.admin.changeMapAccess({ userId: u.id, mapAccess })
				return true
			},
			{ success: m.admin_users_map_changed({ name: u.displayName }) },
		)
		await refresh()
	}

	async function setDisabled(u: AdminUserRow, disabled: boolean) {
		await runAction(() => rpc.admin.setUserDisabled({ userId: u.id, disabled }), {
			success: disabled
				? m.admin_users_disabled({ name: u.displayName })
				: m.admin_users_enabled({ name: u.displayName }),
		})
		await refresh()
	}

	const [search, setSearch] = createSignal('')
	const [status, setStatus] = createSignal<'all' | 'active' | 'disabled'>('all')
	const filtered = createMemo(() => {
		const term = search().trim().toLowerCase()
		return users.data?.filter(
			(u) =>
				(status() === 'all' || u.disabled === (status() === 'disabled')) &&
				(!term ||
					[u.displayName, `@${u.username}`].some((value) =>
						value.toLowerCase().includes(term),
					)),
		)
	})

	const columns: DataTableColumn<AdminUserRow>[] = [
		{
			key: 'displayName',
			label: m.admin_nav_users(),
			sortable: true,
			getValue: (u) => <UserIdentity user={u} self={u.id === ctx().user.id} />,
		},
		{
			key: 'role',
			label: m.invite_role(),
			sortable: true,
			sortValue: (u) => roleLabel(u.role),
			getValue: (u) => roleLabel(u.role),
		},
		{
			key: 'mapAccess',
			label: m.map_access(),
			sortable: true,
			sortValue: (u) => MAP_ACCESS.indexOf(u.mapAccess),
			getValue: (u) => (
				<span class="user-map-access">
					<span class="activity-label">{m.map_access()} · </span>
					{mapAccessLabel(u.mapAccess)}
				</span>
			),
		},
		{
			key: 'disabled',
			label: m.admin_users_status(),
			sortable: true,
			sortValue: (u) => Number(u.disabled),
			getValue: (u) => (
				<Pill variant="neutral" tone={u.disabled ? 'destructive' : 'success'}>
					{u.disabled ? m.admin_users_disabled_badge() : m.admin_users_active()}
				</Pill>
			),
		},
		{
			key: 'lastActiveAt',
			label: m.admin_users_activity(),
			sortable: true,
			sortValue: (u) => u.lastActiveAt?.getTime() ?? 0,
			getValue: (u) => (
				<span class="user-activity">
					<span class="activity-label">{m.admin_users_activity()} · </span>
					{u.lastActiveAt ? formatDate(u.lastActiveAt) : m.admin_users_no_session()}
				</span>
			),
		},
	]
	return (
		<div class="stack gap-4">
			<header class="page-header split users-header">
				<h1 class="page-title row">
					{m.admin_nav_users()} <Pill variant="neutral">{users.data?.length}</Pill>
				</h1>
				<InviteButton />
			</header>
			<div>
				<div class="user-toolbar split gap-3">
					<SearchBar
						ariaLabel={m.admin_users_search()}
						placeholder={m.admin_users_search()}
						value={search()}
						onInput={setSearch}
					/>
					<SegmentedControl
						ariaLabel={m.admin_users_status()}
						options={[
							{ value: 'all', label: m.items_filter_any() },
							{ value: 'active', label: m.admin_users_active() },
							{ value: 'disabled', label: m.admin_users_disabled_badge() },
						]}
						value={status()}
						onChange={setStatus}
					/>
				</div>
				<DataTable
					class="admin-table users-table"
					{...persistedTableWidths('admin.users')}
					rows={() => filtered() ?? []}
					columns={columns}
					getRowId={(u) => u.id}
					defaultSort={{ key: 'displayName', direction: 'asc' }}
					emptyContent={
						<p role="status" class="hint">
							{m.common_no_matches()}
						</p>
					}
					actionsLabel={m.item_actions()}
					rowActions={(u) => (
						<div class="row gap-1">
							<DropdownMenu>
								<DropdownMenuTrigger
									variant="ghost"
									size="icon"
									title={m.admin_users_change_role()}
									aria-label={m.admin_users_role_label({ name: u.displayName })}
								>
									<RoleIcon />
								</DropdownMenuTrigger>
								<DropdownMenuContent>
									<DropdownMenuLabel>{m.invite_role()}</DropdownMenuLabel>
									{ROLES.map((role) => (
										<DropdownMenuItem
											disabled={role === u.role}
											onSelect={() => changeRole(u, role)}
										>
											{roleLabel(role)}
										</DropdownMenuItem>
									))}
									{/* Admins always write. */}
									<Show when={u.role !== 'admin'}>
										<DropdownMenuSeparator />
										<DropdownMenuLabel>{m.map_access()}</DropdownMenuLabel>
										{MAP_ACCESS.map((access) => (
											<DropdownMenuItem
												disabled={access === u.mapAccess}
												onSelect={() => changeMapAccess(u, access)}
											>
												{mapAccessLabel(access)}
											</DropdownMenuItem>
										))}
									</Show>
								</DropdownMenuContent>
							</DropdownMenu>
							<Button
								variant="ghost"
								size="icon"
								title={m.admin_users_reset_password()}
								aria-label={m.admin_users_reset_password()}
								onClick={() => setResetFor(u)}
							>
								<Key />
							</Button>
							<Button
								variant="ghost"
								size="icon"
								title={m.admin_users_reassign_hint()}
								aria-label={m.admin_users_reassign_action({ name: u.displayName })}
								onClick={() => setReassignFor(u)}
							>
								<Transfer />
							</Button>
							<Show when={u.id !== ctx().user.id}>
								<Show
									when={u.disabled}
									fallback={
										<ConfirmButton
											variant="ghost"
											size="icon"
											ariaLabel={m.admin_users_disable()}
											label={m.admin_users_disable()}
											question={m.admin_users_disable_confirm({
												name: u.displayName,
											})}
											destructive
											onConfirm={() => setDisabled(u, true)}
										>
											<Disable />
										</ConfirmButton>
									}
								>
									<Button
										variant="ghost"
										size="icon"
										title={m.admin_users_enable()}
										aria-label={m.admin_users_enable()}
										onClick={() => setDisabled(u, false)}
									>
										<Enable />
									</Button>
								</Show>
							</Show>
						</div>
					)}
				/>
			</div>
			<PendingInvites />
			<ResetPasswordDialog user={resetFor()} onClose={() => setResetFor(null)} />
			<ReassignDialog
				user={reassignFor()}
				users={users.data ?? []}
				onClose={() => setReassignFor(null)}
				refresh={refresh}
			/>
		</div>
	)
}

function UserIdentity(props: { user: AdminUserRow; self: boolean }) {
	return (
		<span class="row gap-3 small">
			<span class="user-initials semibold" aria-hidden="true">
				{props.user.displayName
					.trim()
					.split(/\s+/)
					.slice(0, 2)
					.map((part) => Array.from(part)[0])
					.join('')
					.toUpperCase()}
			</span>
			<span class="stack gap-0 grow">
				<span class="cluster gap-2 semibold">
					<span class="break">{props.user.displayName}</span>
					<Show when={props.self}>
						<Pill variant="neutral">{m.admin_users_you()}</Pill>
					</Show>
				</span>
				<span class="hint break">@{props.user.username}</span>
			</span>
		</span>
	)
}

function ResetPasswordDialog(props: { user: AdminUserRow | null; onClose: () => void }) {
	const changes = useFormChanges()
	const requestClose = () => changes.discard(props.onClose)
	const [pending, setPending] = createSignal(false)
	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const u = props.user
		if (!u) return
		const password = String(new FormData(e.currentTarget as HTMLFormElement).get('password'))
		setPending(true)
		const ok = await runAction(
			async () => {
				await rpc.admin.resetPassword({ userId: u.id, password })
				return true
			},
			{ success: m.admin_users_reset_done({ name: u.displayName }) },
		)
		setPending(false)
		if (ok) props.onClose()
	}
	return (
		<Modal
			open={props.user !== null}
			onClose={requestClose}
			title={m.admin_users_reset_title({ name: props.user?.displayName ?? '' })}
		>
			<form ref={changes.ref} class="stack gap-4" onSubmit={onSubmit}>
				<p class="hint">
					{m.admin_users_reset_hint({ name: props.user?.displayName ?? '' })}
				</p>
				<div class="stack">
					<Label for="reset-password">{m.account_new_password()}</Label>
					<Input
						id="reset-password"
						name="password"
						type="text"
						autocomplete="off"
						required
					/>
				</div>
				<DialogActions onCancel={requestClose}>
					<Button type="submit" disabled={pending()}>
						{m.admin_users_reset_password()}
					</Button>
				</DialogActions>
			</form>
		</Modal>
	)
}

function ReassignDialog(props: {
	user: AdminUserRow | null
	users: AdminUserRow[]
	onClose: () => void
	refresh: () => Promise<void>
}) {
	const [target, setTarget] = createSignal('household')
	const [pending, setPending] = createSignal(false)
	const candidates = () =>
		props.users.filter((u) => u.id !== props.user?.id && !u.disabled && u.role !== 'guest')

	const discard = useUnsavedChanges(() => target() !== 'household')
	const requestClose = () => discard(close)
	function close() {
		props.onClose()
		setTarget('household')
	}

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const u = props.user
		if (!u) return
		const value = target()
		const to: ReassignItemsInput['to'] =
			value === 'household'
				? { ownerKind: 'household' }
				: { ownerKind: 'user', ownerId: value }
		setPending(true)
		try {
			const r = await rpc.items.reassignUserItems({ fromUserId: u.id, to })
			showToast({
				title: m.admin_users_reassign_done({ count: r.count }),
				variant: 'success',
			})
			close()
			await props.refresh()
		} catch (err) {
			if (isSignedOutError(err)) goToLogin()
			else showToast({ title: itemsErrorText(err), variant: 'error' })
		} finally {
			setPending(false)
		}
	}

	return (
		<Modal
			open={props.user !== null}
			onClose={requestClose}
			title={m.admin_users_reassign_title({ name: props.user?.displayName ?? '' })}
		>
			<form class="stack gap-4" onSubmit={onSubmit}>
				<div class="stack">
					<Label for="reassign-target">{m.admin_users_reassign_target()}</Label>
					<Combobox
						id="reassign-target"
						value={target()}
						options={[
							{ value: 'household', label: m.admin_users_reassign_household() },
							...candidates().map((u) => ({ value: u.id, label: u.displayName })),
						]}
						onChange={(v) => v && setTarget(v)}
					/>
				</div>
				<DialogActions onCancel={requestClose}>
					<Button type="submit" disabled={pending()}>
						{m.admin_users_reassign_confirm()}
					</Button>
				</DialogActions>
			</form>
		</Modal>
	)
}
