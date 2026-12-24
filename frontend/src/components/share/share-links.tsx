// Public links to an item or a site (manage only): the working ones with "revoke",
// and the form for a new one. The URL is shown once; the server only keeps a hash.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { formatDate, isoDayInBerlin } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { addDays } from 'shared/src/reminders'
import {
	SHARE_DEFAULT_DAYS,
	SHARE_MAX_DAYS,
	SHARE_PASSWORD_MAX,
	SHARE_PASSWORD_MIN,
} from 'shared/src/shares/constants'
import type { ShareLinkRow, ShareTarget } from 'shared/src/shares/types'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { FormRow } from '~/components/ui/form-row'
import { Input } from '~/components/ui/input'
import { Modal } from '~/components/ui/modal'
import { showToast } from '~/components/ui/toast'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { shareLinksQuery } from '~/lib/shares/queries'

/** The links in a dialog of their own (site page). */
export function ShareLinksDialog(props: {
	target: ShareTarget
	open: boolean
	onClose: () => void
}) {
	const { Scope, discard } = useChangeScope()
	return (
		<Modal open={props.open} onClose={() => discard(props.onClose)} title={m.share_link()}>
			<Show when={props.open}>
				<Scope>
					<ShareLinks target={props.target} />
				</Scope>
			</Show>
		</Modal>
	)
}

export function ShareLinks(props: { target: ShareTarget }) {
	const qc = useQueryClient()
	const links = useQuery(() => shareLinksQuery(props.target))
	const refresh = () =>
		Promise.all([
			qc.invalidateQueries({ queryKey: shareLinksQuery(props.target).queryKey }),
			// The item's history lists created and revoked links.
			props.target.kind === 'item' && qc.invalidateQueries({ queryKey: ['items'] }),
		])
	const [url, setUrl] = createSignal<string>()

	return (
		<div class="stack gap-4">
			<p class="hint">
				{props.target.kind === 'item' ? m.share_hint_item() : m.share_hint_site()}
			</p>
			<Show
				when={url()}
				fallback={
					<NewLink
						target={props.target}
						onCreated={async (created) => {
							setUrl(created)
							await refresh()
						}}
					/>
				}
			>
				{(link) => <CreatedLink url={link()} onAnother={() => setUrl(undefined)} />}
			</Show>
			<Show when={links.data?.length}>
				<section class="stack" aria-labelledby="share-list">
					<h3 id="share-list" class="label-text">
						{m.share_list()}
					</h3>
					<ul class="stack">
						<For each={links.data}>
							{(link) => <LinkRow link={link} onRevoked={refresh} />}
						</For>
					</ul>
				</section>
			</Show>
		</div>
	)
}

function NewLink(props: { target: ShareTarget; onCreated: (url: string) => Promise<void> }) {
	const changes = useFormChanges()
	const [busy, setBusy] = createSignal(false)
	const [details, setDetails] = createSignal(false)
	const today = isoDayInBerlin()

	async function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		const data = new FormData(e.currentTarget)
		// Not trimmed: the visitor types exactly this.
		const password = String(data.get('password') ?? '')
		setBusy(true)
		const r = await runAction(() =>
			rpc.shares.create({
				target: props.target,
				expiresOn: String(data.get('expiresOn')),
				...(password ? { password } : {}),
				showDetails: details(),
			}),
		)
		setBusy(false)
		if (r) await props.onCreated(r.url)
	}

	return (
		<form ref={changes.ref} class="stack gap-3 inline-fields" onSubmit={submit}>
			<FormRow id="share-expires" label={m.share_expires()} required>
				{(a) => (
					<Input
						{...a}
						type="date"
						name="expiresOn"
						min={today}
						max={addDays(today, SHARE_MAX_DAYS)}
						value={addDays(today, SHARE_DEFAULT_DAYS)}
					/>
				)}
			</FormRow>
			<FormRow
				id="share-password"
				label={m.share_password()}
				hint={m.share_password_hint({ min: SHARE_PASSWORD_MIN })}
			>
				{(a) => (
					<Input
						{...a}
						name="password"
						autocomplete="off"
						autocapitalize="none"
						spellcheck={false}
						minLength={SHARE_PASSWORD_MIN}
						maxLength={SHARE_PASSWORD_MAX}
					/>
				)}
			</FormRow>
			<Show when={props.target.kind === 'item'}>
				<div class="stack">
					<span class="label-text">{m.share_details_label()}</span>
					<Checkbox
						name="details"
						label={m.share_details()}
						checked={details()}
						onChange={setDetails}
					/>
				</div>
			</Show>
			<Button type="submit" class="self-start" disabled={busy()}>
				{m.share_create()}
			</Button>
		</form>
	)
}

function CreatedLink(props: { url: string; onAnother: () => void }) {
	let input!: HTMLInputElement
	async function copy() {
		try {
			await navigator.clipboard.writeText(props.url)
			showToast({ title: m.invite_copied(), variant: 'success' })
		} catch {
			// Clipboard blocked (e.g. plain http): the field is selectable instead.
			input.focus()
		}
	}
	return (
		<div class="soft-box soft-box-primary">
			<label for="share-url" class="label-text">
				{m.share_link()}
			</label>
			<p class="small">{m.share_created_once()}</p>
			<Input
				id="share-url"
				ref={input}
				value={props.url}
				readOnly
				onFocus={(e) => e.currentTarget.select()}
				class="mono small"
			/>
			<div class="cluster">
				<Button onClick={copy}>{m.invite_copy()}</Button>
				<Button variant="outline" onClick={() => props.onAnother()}>
					{m.share_another()}
				</Button>
			</div>
		</div>
	)
}

function LinkRow(props: { link: ShareLinkRow; onRevoked: () => Promise<unknown> }) {
	const l = () => props.link
	return (
		<li class="cluster list-row">
			<div class="push-left stack gap-half">
				<span class="medium">
					{[
						// Expiry is the midnight after the last day.
						m.share_until({ date: formatDate(l().expiresAt.getTime() - 1) }),
						l().hasPassword && m.share_with_password(),
						l().showDetails && m.share_with_details(),
					]
						.filter(Boolean)
						.join(' · ')}
				</span>
				<span class="fine-print">
					{formatDate(l().createdAt)} · {m.invite_created_by({ name: l().createdByName })}
				</span>
				<Show when={!l().active}>
					<span class="error-text small">
						{m.share_suspended({ name: l().createdByName })}
					</span>
				</Show>
			</div>
			<ConfirmButton
				label={m.share_revoke()}
				question={m.share_revoke_question()}
				destructive
				onConfirm={async () => {
					await runAction(() => rpc.shares.revoke({ id: l().id }), {
						success: m.share_revoked(),
					})
					await props.onRevoked()
				}}
			/>
		</li>
	)
}
