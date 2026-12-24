import { useQuery, useQueryClient } from '@tanstack/solid-query'
import type { MapAccess, Role } from 'backend/src/authz/ctx'
import { formatDateTime } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { DialogActions } from '~/components/ui/dialog-actions'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Modal } from '~/components/ui/modal'
import { showToast } from '~/components/ui/toast'
import { useFormChanges } from '~/components/unsaved-changes'
import { adminInvitesQuery } from '~/lib/admin-queries'
import { mapAccessLabel, roleLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

const Mail = iconOf('mail')

export function InviteButton() {
	const [open, setOpen] = createSignal(false)
	const qc = useQueryClient()

	const [link, setLink] = createSignal<string | null>(null)
	const [role, setRole] = createSignal<Role>('member')
	/** Undefined: what the role usually gets. */
	const [pickedAccess, setPickedAccess] = createSignal<MapAccess>()
	const mapAccess = (): MapAccess =>
		role() === 'admin' ? 'write' : (pickedAccess() ?? (role() === 'guest' ? 'none' : 'write'))
	const [busy, setBusy] = createSignal(false)
	const refresh = () => qc.invalidateQueries({ queryKey: adminInvitesQuery().queryKey })

	const changes = useFormChanges()
	const requestClose = () =>
		changes.discard(() => {
			setOpen(false)
			setLink(null)
			setRole('member')
			setPickedAccess(undefined)
		})
	async function onCreate(e: SubmitEvent) {
		e.preventDefault()
		const form = new FormData(e.currentTarget as HTMLFormElement)
		setBusy(true)
		const r = await runAction(() =>
			rpc.admin.createInvite({
				role: role(),
				mapAccess: mapAccess(),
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
				<Modal open={open()} onClose={requestClose} title={m.invite_create()}>
					<p class="hint">{m.invite_admin_intro()}</p>
					<Show when={open() && !link()}>
						<form ref={changes.ref} class="stack gap-4" onSubmit={onCreate}>
							<div class="invite-fields">
								<Label for="invite-role">{m.invite_role()}</Label>
								<Combobox
									id="invite-role"
									name="role"
									value={role()}
									onChange={(r) => {
										if (!r) return
										setRole(r as Role)
										setPickedAccess(undefined)
									}}
									required
									options={(['member', 'guest', 'admin'] as const).map((r) => ({
										value: r,
										label: roleLabel(r),
									}))}
								/>
								<Show when={role() !== 'admin'}>
									<Label for="invite-map">{m.map_access()}</Label>
									<Combobox
										id="invite-map"
										name="mapAccess"
										value={mapAccess()}
										onChange={(a) => a && setPickedAccess(a as MapAccess)}
										required
										options={(['none', 'read', 'write'] as const).map((a) => ({
											value: a,
											label: mapAccessLabel(a),
										}))}
									/>
								</Show>
								<Label for="invite-days">{m.invite_expiry()}</Label>
								<Input
									id="invite-days"
									name="days"
									type="number"
									min={1}
									max={30}
									step={1}
									value={7}
									required
								/>
							</div>
							<DialogActions onCancel={requestClose}>
								<Button type="submit" disabled={busy()}>
									{m.invite_create()}
								</Button>
							</DialogActions>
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
		<section class="page-section">
			<header class="stack gap-1">
				<h2 class="section-title">{m.invite_pending_title()}</h2>
			</header>
			<div>
				<Show
					when={(pending.data ?? []).length > 0}
					fallback={<p class="hint">{m.invite_pending_empty()}</p>}
				>
					<ul class="stack" aria-label={m.invite_pending_title()}>
						<For each={pending.data}>
							{(inv) => (
								<li class="cluster list-row">
									<div class="push-left stack gap-half">
										<span class="medium">
											{roleLabel(inv.role)} ·{' '}
											{m.invite_map_access({
												access: mapAccessLabel(inv.mapAccess),
											})}
										</span>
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
			</div>
		</section>
	)
}
