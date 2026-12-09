import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Card, CardContent } from '~/components/ui/card'
import { Combobox } from '~/components/ui/combobox'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { Pill } from '~/components/ui/pill'
import { showToast } from '~/components/ui/toast'
import { adminUsersQuery } from '~/lib/admin-queries'
import { guardSection } from '~/lib/admin-sections'
import { goToLogin, isSignedOutError } from '~/lib/error-text'
import { formatDate } from '~/lib/format'
import { itemsErrorText } from '~/lib/items/errors'
import type { ReassignItemsInput } from '~/lib/items/inputs'
import { roleLabel } from '~/lib/labels'
import { runAction } from '~/lib/run-action'
import { m } from '~/paraglide/messages'
import { adminChangeRole, adminResetPassword, adminSetUserDisabled } from '~/server/admin/functions'
import type { AdminUserRow } from '~/server/admin/users'
import type { Role } from '~/server/authz/ctx'
import { reassignUserItemsFn } from '~/server/items/functions'

const ROLES: Role[] = ['admin', 'member', 'guest']

export const Route = createFileRoute('/_authed/admin/users')({
	beforeLoad: ({ context }) => guardSection(context.user.role, '/admin/users'),
	loader: ({ context }) => context.queryClient.ensureQueryData(adminUsersQuery()),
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
				await adminChangeRole({ data: { userId: u.id, role } })
				return true
			},
			{ success: m.admin_users_role_changed({ name: u.displayName }) },
		)
		await refresh()
	}

	async function setDisabled(u: AdminUserRow, disabled: boolean) {
		await runAction(() => adminSetUserDisabled({ data: { userId: u.id, disabled } }), {
			success: disabled
				? m.admin_users_disabled({ name: u.displayName })
				: m.admin_users_enabled({ name: u.displayName }),
		})
		await refresh()
	}

	return (
		<div class="grid gap-3">
			<p class="text-sm text-muted-foreground">{m.admin_users_intro()}</p>
			<ul class="grid gap-3" aria-label={m.admin_nav_users()}>
				<For each={users.data}>
					{(u) => {
						const self = () => u.id === ctx().user.id
						return (
							<li>
								<Card aria-label={u.displayName}>
									<CardContent class="grid gap-3 pt-4">
										<div class="flex flex-wrap items-center gap-2">
											<span class="font-semibold">{u.displayName}</span>
											<span class="text-sm text-muted-foreground">
												@{u.username}
											</span>
											<Show when={self()}>
												<Pill variant="neutral">{m.admin_users_you()}</Pill>
											</Show>
											<Pill
												variant="neutral"
												tone={u.disabled ? 'destructive' : undefined}
											>
												{u.disabled
													? m.admin_users_disabled_badge()
													: m.admin_users_active()}
											</Pill>
										</div>
										<div class="grid gap-1 text-sm text-muted-foreground">
											<span>
												{u.lastActiveAt
													? m.admin_users_last_active({
															date: formatDate(u.lastActiveAt),
														})
													: m.admin_users_no_session()}
											</span>
											<Show when={u.groups.length > 0}>
												<span>
													{m.admin_users_groups({
														groups: u.groups.join(', '),
													})}
												</span>
											</Show>
										</div>
										<div class="flex flex-wrap items-center gap-2">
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
												size="sm"
												onClick={() => setResetFor(u)}
											>
												{m.admin_users_reset_password()}
											</Button>
											<Button
												variant="outline"
												size="sm"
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
															onConfirm={() => setDisabled(u, true)}
														/>
													</Show>
												}
											>
												<Button
													variant="outline"
													size="sm"
													onClick={() => setDisabled(u, false)}
												>
													{m.admin_users_enable()}
												</Button>
											</Show>
										</div>
									</CardContent>
								</Card>
							</li>
						)
					}}
				</For>
			</ul>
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
				await adminResetPassword({ data: { userId: u.id, password } })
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
			<form class="grid gap-4" onSubmit={onSubmit}>
				<p class="text-sm text-muted-foreground">
					{m.admin_users_reset_hint({ name: props.user?.displayName ?? '' })}
				</p>
				<div class="grid gap-2">
					<Label for="reset-password">{m.account_new_password()}</Label>
					<Input
						id="reset-password"
						name="password"
						type="text"
						autocomplete="off"
						required
					/>
				</div>
				<div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
			const r = await reassignUserItemsFn({ data: { fromUserId: u.id, to } })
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
			<form class="grid gap-4" onSubmit={onSubmit}>
				<div class="grid gap-2">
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
				<div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
