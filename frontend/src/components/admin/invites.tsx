import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import type { Role } from 'backend/src/authz/ctx'
import { formatDateTime } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { showToast } from '~/components/ui/toast'
import { adminInvitesQuery } from '~/lib/admin-queries'
import { roleLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

const EXPIRY_DAYS = [1, 3, 7, 14, 30]

const Mail = iconOf('mail')

export function InviteButton() {
	const [open, setOpen] = createSignal(false)
	const qc = useQueryClient()

	const [link, setLink] = createSignal<string | null>(null)
	const [busy, setBusy] = createSignal(false)
	const [role, setRole] = createSignal<Role>('member')
	const [days, setDays] = createSignal('7')
	const refresh = () => qc.invalidateQueries({ queryKey: adminInvitesQuery().queryKey })

	async function onCreate(e: SubmitEvent) {
		e.preventDefault()
		const form = new FormData(e.currentTarget as HTMLFormElement)
		setBusy(true)
		const r = await runAction(() =>
			rpc.admin.createInvite({
				role: String(form.get('role')) as Role,
				expiresInDays: Number(form.get('days')),
			}),
		)
		setBusy(false)
		if (r) {
			setLink(r.url)
			await refresh()
		}
	}

	async function copy() {
		const l = link()
		if (!l) return
		try {
			await navigator.clipboard.writeText(l)
			showToast({ title: m.invite_copied(), variant: 'success' })
		} catch {
			// Clipboard blocked (e.g. plain http): the field is selectable instead.
			document.getElementById('invite-link')?.focus()
		}
	}

	return (
		<>
			<Button onClick={() => setOpen(true)}>
				<Mail size={18} />
				{m.admin_users_invite()}
			</Button>
			{/* Keep the native dialog in a stable DOM parent when its content changes. */}
			<Portal>
				<Modal
					open={open()}
					onClose={() => {
						setOpen(false)
						setLink(null)
						setRole('member')
						setDays('7')
					}}
					title={m.invite_create()}
				>
					<p class="hint">{m.invite_admin_intro()}</p>
					<Show when={!link()}>
						<form class="stack gap-4" onSubmit={onCreate}>
							<div class="stack">
								<span id="invite-role" class="label-text">
									{m.invite_role()}
								</span>
								<SegmentedControl
									name="role"
									labelledBy="invite-role"
									options={(['member', 'guest', 'admin'] as const).map((r) => ({
										value: r,
										label: roleLabel(r),
									}))}
									value={role()}
									onChange={setRole}
								/>
							</div>
							<div class="stack">
								<span id="invite-days" class="label-text">
									{m.invite_expiry()}
								</span>
								<SegmentedControl
									name="days"
									labelledBy="invite-days"
									options={EXPIRY_DAYS.map((d) => ({
										value: String(d),
										label: String(d),
									}))}
									value={days()}
									onChange={setDays}
								/>
							</div>
							<Button type="submit" disabled={busy()}>
								{m.invite_create()}
							</Button>
						</form>
					</Show>
					<Show when={link()}>
						{(l) => (
							<div class="soft-box soft-box-primary">
								<Label for="invite-link">{m.invite_link_label()}</Label>
								<p class="small">{m.invite_created_once()}</p>
								<Input
									id="invite-link"
									value={l()}
									readOnly
									onFocus={(e) => e.currentTarget.select()}
									class="mono small"
								/>
								<Button variant="outline" class="self-start" onClick={copy}>
									{m.invite_copy()}
								</Button>
							</div>
						)}
					</Show>
				</Modal>
			</Portal>
		</>
	)
}

export function PendingInvites() {
	const qc = useQueryClient()
	const pending = useQuery(() => adminInvitesQuery())
	const refresh = () => qc.invalidateQueries({ queryKey: adminInvitesQuery().queryKey })
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>{m.invite_pending_title()}</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<Show
					when={(pending.data ?? []).length > 0}
					fallback={<p class="hint">{m.invite_pending_empty()}</p>}
				>
					<ul class="stack" aria-label={m.invite_pending_title()}>
						<For each={pending.data}>
							{(inv) => (
								<li class="cluster box-row">
									<div class="push-left stack gap-half">
										<span class="medium">{roleLabel(inv.role)}</span>
										<span class="fine-print">
											{m.invite_pending_until({
												date: formatDateTime(inv.expiresAt),
											})}{' '}
											·{' '}
											{inv.createdByName
												? m.invite_created_by({
														name: inv.createdByName,
													})
												: m.invite_created_by_system()}
										</span>
									</div>
									<ConfirmButton
										label={m.invite_revoke()}
										question={m.invite_revoke_confirm()}
										destructive
										onConfirm={async () => {
											await runAction(
												() =>
													rpc.admin.revokeInvite({
														inviteId: inv.id,
													}),
												{
													success: m.invite_revoked(),
												},
											)
											await refresh()
										}}
									/>
								</li>
							)}
						</For>
					</ul>
				</Show>
			</CardContent>
		</Card>
	)
}
