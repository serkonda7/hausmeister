import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { formatDate } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { Textarea } from '~/components/ui/textarea'
import { useFormChanges } from '~/components/unsaved-changes'
import { copyText } from '~/lib/copy-text'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { myAccessTokensQuery } from '~/lib/session-query'

/** Access tokens for AI clients (account page). */
export function AccessTokensSection() {
	const qc = useQueryClient()
	const list = useQuery(() => myAccessTokensQuery())
	// The token lives only here: never in the query cache, the URL or storage.
	const [created, setCreated] = createSignal<{ name: string; token: string }>()
	const refresh = () => qc.invalidateQueries({ queryKey: myAccessTokensQuery().queryKey })

	async function revoke(id: string) {
		const ok = await runAction(() => rpc.accessTokens.revoke({ id }), {
			success: m.account_tokens_revoked(),
		})
		if (ok) await refresh()
	}

	return (
		<section class="page-section">
			<header class="stack gap-1">
				<h2 class="section-title">{m.account_tokens_title()}</h2>
				<p class="hint">{m.account_tokens_intro()}</p>
			</header>
			<div class="stack gap-4">
				<Show
					when={(list.data ?? []).length > 0}
					fallback={<p class="hint">{m.account_tokens_empty()}</p>}
				>
					<ul class="stack" aria-label={m.account_tokens_title()}>
						<For each={list.data}>
							{(t) => (
								<li class="row list-row">
									<div class="grow break">
										<p class="medium">{t.name}</p>
										<p class="fine-print">
											{t.write
												? m.account_tokens_write()
												: m.account_tokens_read()}
											{' · '}
											{m.account_tokens_created_at({
												date: formatDate(t.createdAt),
											})}
											{' · '}
											{t.lastUsedAt
												? m.account_tokens_used_at({
														date: formatDate(t.lastUsedAt),
													})
												: m.account_tokens_unused()}
										</p>
									</div>
									<ConfirmButton
										label={m.account_tokens_revoke()}
										question={m.account_tokens_revoke_confirm({ name: t.name })}
										destructive
										onConfirm={() => revoke(t.id)}
									/>
								</li>
							)}
						</For>
					</ul>
				</Show>
				<Show
					when={created()}
					fallback={
						<CreateForm
							onCreated={async (token) => {
								setCreated(token)
								await refresh()
							}}
						/>
					}
				>
					{(c) => <CreatedToken {...c()} onDone={() => setCreated(undefined)} />}
				</Show>
			</div>
		</section>
	)
}

function CreateForm(props: { onCreated: (t: { name: string; token: string }) => unknown }) {
	const [write, setWrite] = createSignal<'read' | 'write'>('read')
	const [pending, setPending] = createSignal(false)
	const changes = useFormChanges()

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const name = String(new FormData(e.currentTarget as HTMLFormElement).get('tokenName'))
		setPending(true)
		const r = await runAction(() =>
			rpc.accessTokens.create({ name, write: write() === 'write' }),
		)
		setPending(false)
		if (r) await props.onCreated({ name: name.trim(), token: r.token })
	}

	return (
		<form ref={changes.ref} class="stack gap-3 inline-fields" onSubmit={onSubmit}>
			<div class="stack">
				<Label class="label-text" for="tokenName">
					{m.account_tokens_name()}
				</Label>
				<Input
					id="tokenName"
					name="tokenName"
					placeholder={m.account_tokens_name_placeholder()}
					maxLength={60}
					// Spaces alone would be refused by the server.
					pattern=".*\S.*"
					required
				/>
			</div>
			<div class="stack">
				<span id="token-access" class="label-text">
					{m.account_tokens_access()}
				</span>
				<SegmentedControl
					name="tokenAccess"
					labelledBy="token-access"
					options={[
						{ value: 'read', label: m.account_tokens_read() },
						{ value: 'write', label: m.account_tokens_write() },
					]}
					value={write()}
					onChange={setWrite}
				/>
			</div>
			<Button type="submit" class="self-start" disabled={pending()}>
				{m.account_tokens_create()}
			</Button>
		</form>
	)
}

function CreatedToken(props: { name: string; token: string; onDone: () => void }) {
	const url = `${location.origin}/api/mcp`
	return (
		<div class="soft-box soft-box-primary">
			<p class="medium break">{props.name}</p>
			<p class="small" role="status">
				{m.account_tokens_once()}
			</p>
			<CopyField id="token-value" label={m.account_tokens_token()} value={props.token} />
			<CopyField id="token-url" label={m.account_tokens_url()} value={url} />
			<CopyField
				id="token-command"
				label={m.account_tokens_command()}
				value={`claude mcp add --transport http hausmeister ${url} --header "Authorization: Bearer ${props.token}"`}
				multiline
			/>
			<Button variant="outline" class="self-start" onClick={() => props.onDone()}>
				{m.account_tokens_done()}
			</Button>
		</div>
	)
}

/** A read-only value with its copy button. */
function CopyField(props: { id: string; label: string; value: string; multiline?: boolean }) {
	let field!: HTMLInputElement | HTMLTextAreaElement
	async function copy() {
		// Without a clipboard the selected field can be copied by hand.
		if (!(await copyText(props.value, { copied: m.account_tokens_copied() }))) field.select()
	}
	const attrs = {
		get id() {
			return props.id
		},
		get value() {
			return props.value
		},
		readOnly: true,
		spellcheck: false,
		onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) =>
			e.currentTarget.select(),
	}
	return (
		<div class="stack gap-1">
			<Label class="label-text" for={props.id}>
				{props.label}
			</Label>
			<div class="row">
				<Show
					when={props.multiline}
					fallback={<Input ref={(e) => (field = e)} class="mono small grow" {...attrs} />}
				>
					<Textarea
						ref={(e) => (field = e)}
						class="mono small grow"
						rows={6}
						{...attrs}
					/>
				</Show>
				<Button
					variant="outline"
					size="icon"
					class="no-shrink"
					aria-label={m.account_tokens_copy({ label: props.label })}
					title={m.account_tokens_copy({ label: props.label })}
					onClick={copy}
				>
					<Icon name="copy" size={18} />
				</Button>
			</div>
		</div>
	)
}
