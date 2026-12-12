import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import type { AdminUserRow } from 'backend/src/admin/users'
import type { Role } from 'backend/src/authz/ctx'
import { goToLogin, isSignedOutError } from 'shared/src/error-text'
import { formatDate } from 'shared/src/format'
import { itemsErrorText } from 'shared/src/items/errors'
import type { ReassignItemsInput } from 'shared/src/items/inputs'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { InviteButton, PendingInvites } from '~/components/admin/invites'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Combobox } from '~/components/ui/combobox'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { SearchBar } from '~/components/ui/search-bar'
import { showToast } from '~/components/ui/toast'
import { adminInvitesQuery, adminUsersQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { roleLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

const Chevron = iconOf('chevron-right')
const ROLES: Role[] = ['admin', 'member', 'guest']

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

	/** The control keeps showing `u.role` until the refresh, so a refusal needs no undo. */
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

	return (
		<div class="stack gap-4">
			<div class="split">
				<h2 class="section-title row">
					{m.admin_nav_users()} <Pill variant="neutral">{users.data?.length}</Pill>
				</h2>
				<InviteButton />
			</div>
			<Card>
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
				<Show
					when={filtered()?.length}
					fallback={
						<p class="user-empty hint" role="status">
							{m.common_no_matches()}
						</p>
					}
				>
					<div class="user-grid user-head fine-print medium" aria-hidden="true">
						<span>{m.admin_nav_users()}</span>
						<span>{m.invite_role()}</span>
						<span>{m.admin_users_status()}</span>
						<span>{m.admin_users_activity()}</span>
					</div>
					<ul aria-label={m.admin_nav_users()}>
						<For each={filtered()}>
							{(u) => {
								const self = () => u.id === ctx().user.id
								return (
									<li class="user-entry">
										<details>
											<UserSummary user={u} self={self()} />
											<div class="user-actions cluster gap-3">
												<SegmentedControl
													ariaLabel={m.admin_users_role_label({
														name: u.displayName,
													})}
													options={ROLES.map((r) => ({
														value: r,
														label: roleLabel(r),
													}))}
													value={u.role}
													onChange={(r) => changeRole(u, r)}
												/>
												<Button
													variant="outline"
													onClick={() => setResetFor(u)}
												>
													{m.admin_users_reset_password()}
												</Button>
												<Button
													variant="outline"
													onClick={() => setReassignFor(u)}
												>
													{m.admin_users_reassign_action()}
												</Button>
												<Show
													when={u.disabled}
													fallback={
														<Show when={!self()}>
															<ConfirmButton
																label={m.admin_users_disable()}
																question={m.admin_users_disable_confirm(
																	{ name: u.displayName },
																)}
																destructive
																size="default"
																onConfirm={() =>
																	setDisabled(u, true)
																}
															/>
														</Show>
													}
												>
													<Button
														variant="outline"
														onClick={() => setDisabled(u, false)}
													>
														{m.admin_users_enable()}
													</Button>
												</Show>
											</div>
										</details>
									</li>
								)
							}}
						</For>
					</ul>
				</Show>
			</Card>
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

function UserSummary(props: { user: AdminUserRow; self: boolean }) {
	return (
		<summary class="user-grid small">
			<span class="row gap-3">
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

			<span class="user-status">
				<Pill variant="neutral" tone={props.user.disabled ? 'destructive' : 'success'}>
					{props.user.disabled ? m.admin_users_disabled_badge() : m.admin_users_active()}
				</Pill>
			</span>
			<span class="split user-meta gap-1">
				<span>{roleLabel(props.user.role)}</span>
				<span class="user-activity hint">
					{props.user.lastActiveAt ? (
						<>
							<span class="user-date">{formatDate(props.user.lastActiveAt)}</span>
							<span class="user-date-label">
								{m.admin_users_last_active({
									date: formatDate(props.user.lastActiveAt),
								})}
							</span>
						</>
					) : (
						m.admin_users_no_session()
					)}
				</span>
			</span>
			<Chevron size={18} />
		</summary>
	)
}

function ResetPasswordDialog(props: { user: AdminUserRow | null; onClose: () => void }) {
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
			onClose={() => props.onClose()}
			title={m.admin_users_reset_title({ name: props.user?.displayName ?? '' })}
		>
			<form class="stack gap-4" onSubmit={onSubmit}>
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
				<div class="actions">
					<Button variant="outline" type="button" onClick={props.onClose}>
						{m.common_cancel()}
					</Button>
					<Button type="submit" disabled={pending()}>
						{m.admin_users_reset_password()}
					</Button>
				</div>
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
			onClose={() => close()}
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
				<div class="actions">
					<Button variant="outline" type="button" onClick={close}>
						{m.common_cancel()}
					</Button>
					<Button type="submit" disabled={pending()}>
						{m.admin_users_reassign_confirm()}
					</Button>
				</div>
			</form>
		</Modal>
	)
}
