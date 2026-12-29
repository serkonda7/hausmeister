import { SegmentedControl } from '@serkonda7/solid-components'
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute, useRouter } from '@tanstack/solid-router'
import type { BottomNav } from 'shared/src/bottom-nav'
import { formatDate } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import { createSignal, For, Show } from 'solid-js'
import { logout } from '~/components/app-shell'
import { ConfirmButton } from '~/components/confirm-dialog'
import { GoogleButton } from '~/components/google-button'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { PageHeader } from '~/components/ui/page-header'
import { showToast } from '~/components/ui/toast'
import { useFormChanges } from '~/components/unsaved-changes'
import { authClient } from '~/lib/auth-client'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { str } from '~/lib/search-params'
import { loginMethodsQuery, myPasskeysQuery, sessionQuery } from '~/lib/session-query'

export const Route = createFileRoute('/_authed/account')({
	validateSearch: (raw): { error?: string } => ({ error: str(raw.error, 100) }),
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(myPasskeysQuery()),
			context.queryClient.ensureQueryData(loginMethodsQuery()),
		]),
	head: () => ({ meta: [{ title: `${m.account_title()} · ${m.app_name()}` }] }),
	component: AccountPage,
})

function AccountPage() {
	const ctx = Route.useRouteContext()
	const methods = useQuery(loginMethodsQuery)
	const search = Route.useSearch()
	const qc = useQueryClient()
	async function unlink() {
		if (await runAction(() => rpc.auth.unlinkGoogle()))
			await qc.invalidateQueries({ queryKey: loginMethodsQuery().queryKey })
	}
	return (
		<div class="stack gap-4">
			<PageHeader title={m.account_title()}>
				<Button variant="outline" onClick={logout}>
					{m.nav_logout()}
				</Button>
			</PageHeader>
			<ProfileSection />
			<Show when={can(ctx().user, 'map.read')}>
				<SmartphoneSection />
			</Show>
			<Show when={methods.data?.enabled || methods.data?.google}>
				<section class="page-section">
					<header class="stack gap-1">
						<h2 class="section-title">{m.google_account()}</h2>
						<p class="hint">
							{methods.data?.google ? m.google_linked() : m.google_link_hint()}
						</p>
					</header>
					<div>
						<Show when={search().error}>
							<p role="alert" class="error-text">
								{m.google_link_failed()}
							</p>
						</Show>
						<Show
							when={!methods.data?.google}
							fallback={
								<Show when={methods.data?.password}>
									<ConfirmButton
										label={m.google_unlink()}
										question={m.google_unlink_confirm()}
										onConfirm={unlink}
									/>
								</Show>
							}
						>
							<GoogleButton link />
						</Show>
					</div>
				</section>
			</Show>
			<Show when={methods.data?.password}>
				<PasswordSection />
			</Show>
			<PasskeysSection />
		</div>
	)
}

function ProfileSection() {
	const ctx = Route.useRouteContext()
	const router = useRouter()
	const qc = useQueryClient()
	const [pending, setPending] = createSignal(false)

	const changes = useFormChanges()
	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const displayName = String(
			new FormData(e.currentTarget as HTMLFormElement).get('displayName'),
		)
		setPending(true)
		const ok = await runAction(() => rpc.auth.updateDisplayName({ displayName }), {
			success: m.account_display_name_saved(),
		})
		setPending(false)
		if (ok) {
			changes.reset()
			await qc.invalidateQueries({ queryKey: sessionQuery().queryKey })
			await router.invalidate()
		}
	}

	return (
		<section class="page-section">
			<header class="stack gap-1">
				<h2 class="section-title">{m.account_profile()}</h2>
				<p class="hint">{m.account_username({ username: ctx().user.username })}</p>
			</header>
			<div>
				<form ref={changes.ref} class="stack gap-3 inline-fields" onSubmit={onSubmit}>
					<div class="stack">
						<Label class="label-text" for="displayName">
							{m.auth_display_name()}
						</Label>
						<Input
							id="displayName"
							name="displayName"
							value={ctx().user.displayName}
							maxLength={60}
							autocomplete="name"
							required
						/>
					</div>
					<Button type="submit" class="self-start" disabled={pending()}>
						{m.common_save()}
					</Button>
				</form>
			</div>
		</section>
	)
}

/** The phone's bottom bar. Only offered with access to the map: without it there is one layout. */
function SmartphoneSection() {
	const ctx = Route.useRouteContext()
	const router = useRouter()
	const qc = useQueryClient()
	const [choice, setChoice] = createSignal<BottomNav>(ctx().user.bottomNav)
	const [pending, setPending] = createSignal(false)

	async function choose(bottomNav: BottomNav) {
		setChoice(bottomNav)
		setPending(true)
		const ok = await runAction(() => rpc.auth.updateBottomNav({ bottomNav }), {
			success: m.account_bottom_nav_saved(),
		})
		if (ok) {
			await qc.invalidateQueries({ queryKey: sessionQuery().queryKey })
			await router.invalidate()
		} else setChoice(ctx().user.bottomNav)
		setPending(false)
	}

	return (
		<section class="page-section">
			<header>
				<h2 class="section-title">{m.account_smartphone()}</h2>
			</header>
			<div class="inline-fields">
				<div class="stack">
					<span class="label-text" id="bottom-nav-label">
						{m.account_bottom_nav()}
					</span>
					<SegmentedControl<BottomNav>
						labelledBy="bottom-nav-label"
						class="self-start"
						options={[
							{ value: 'inventory', label: m.nav_group_inventory() },
							{ value: 'explore', label: m.nav_group_explore() },
						]}
						value={choice()}
						onChange={(v) => void choose(v)}
						disabled={pending()}
					/>
					<p class="hint">
						{choice() === 'explore'
							? m.account_bottom_nav_hint_explore()
							: m.account_bottom_nav_hint_inventory()}
					</p>
				</div>
			</div>
		</section>
	)
}

function PasswordSection() {
	const ctx = Route.useRouteContext()
	const [error, setError] = createSignal<string | null>(null)
	const [pending, setPending] = createSignal(false)

	const changes = useFormChanges()
	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const formEl = e.currentTarget as HTMLFormElement
		const form = new FormData(formEl)
		const newPassword = String(form.get('newPassword') ?? '')
		setError(null)
		if (newPassword !== String(form.get('newPassword2') ?? '')) {
			setError(m.auth_error_password_mismatch())
			return
		}
		if (newPassword.length === 0) {
			setError(m.auth_error_password_too_short())
			return
		}
		setPending(true)
		const { error } = await authClient.changePassword({
			currentPassword: String(form.get('currentPassword') ?? ''),
			newPassword,
			revokeOtherSessions: true,
		})
		setPending(false)
		if (error) {
			setError(
				error.code === 'INVALID_PASSWORD'
					? m.account_password_wrong()
					: error.status === 429
						? m.auth_error_rate_limited()
						: error.code === 'PASSWORD_TOO_SHORT'
							? m.auth_error_password_too_short()
							: m.error_generic(),
			)
			return
		}
		formEl.reset()
		showToast({ title: m.account_password_changed(), variant: 'success' })
	}

	return (
		<section class="page-section">
			<header class="stack gap-1">
				<h2 class="section-title">{m.account_password_title()}</h2>
			</header>
			<div>
				<form ref={changes.ref} class="stack gap-3 inline-fields" onSubmit={onSubmit}>
					{/* Lets password managers attach the new password to the right account. */}
					<input
						type="text"
						name="username"
						autocomplete="username"
						value={ctx().user.username}
						hidden
						readOnly
					/>
					<div class="stack">
						<Label class="label-text" for="currentPassword">
							{m.account_current_password()}
						</Label>
						<Input
							id="currentPassword"
							name="currentPassword"
							type="password"
							autocomplete="current-password"
							required
						/>
					</div>
					<div class="stack">
						<Label class="label-text" for="newPassword">
							{m.account_new_password()}
						</Label>
						<Input
							id="newPassword"
							name="newPassword"
							type="password"
							autocomplete="new-password"
							required
						/>
					</div>
					<div class="stack">
						<Label class="label-text" for="newPassword2">
							{m.auth_password_repeat()}
						</Label>
						<Input
							id="newPassword2"
							name="newPassword2"
							type="password"
							autocomplete="new-password"
							required
						/>
					</div>
					<Show when={error()}>
						<p role="alert" class="error-text">
							{error()}
						</p>
					</Show>
					<Button type="submit" class="self-start" disabled={pending()}>
						{m.account_password_submit()}
					</Button>
				</form>
			</div>
		</section>
	)
}

function PasskeysSection() {
	const qc = useQueryClient()
	const list = useQuery(() => myPasskeysQuery())
	const [adding, setAdding] = createSignal(false)
	const [renaming, setRenaming] = createSignal<string | null>(null)
	const refresh = () => qc.invalidateQueries({ queryKey: myPasskeysQuery().queryKey })

	const add = useFormChanges()
	const rename = useFormChanges()
	async function onAdd(e: SubmitEvent) {
		e.preventDefault()
		const formEl = e.currentTarget as HTMLFormElement
		const name = String(new FormData(formEl).get('passkeyName') ?? '').trim()
		setAdding(true)
		const res = await authClient.passkey.addPasskey({ name: name || undefined })
		setAdding(false)
		if (res?.error) {
			showToast({ title: m.account_passkey_add_failed(), variant: 'error' })
			return
		}
		formEl.reset()
		showToast({ title: m.account_passkey_added(), variant: 'success' })
		await refresh()
	}

	async function onRename(e: SubmitEvent, id: string) {
		e.preventDefault()
		const name = String(
			new FormData(e.currentTarget as HTMLFormElement).get('name') ?? '',
		).trim()
		if (!name) return
		const { error } = await authClient.passkey.updatePasskey({ id, name })
		if (error) showToast({ title: m.error_generic(), variant: 'error' })
		else {
			showToast({ title: m.account_passkey_renamed(), variant: 'success' })
			setRenaming(null)
			await refresh()
		}
	}

	async function onDelete(id: string) {
		const { error } = await authClient.passkey.deletePasskey({ id })
		if (error) showToast({ title: m.error_generic(), variant: 'error' })
		else {
			showToast({ title: m.account_passkey_deleted(), variant: 'success' })
			await refresh()
		}
	}

	return (
		<section class="page-section">
			<header class="stack gap-1">
				<h2 class="section-title">{m.account_passkeys_title()}</h2>
				<p class="hint">{m.account_passkeys_intro()}</p>
			</header>
			<div class="stack gap-4">
				<Show
					when={(list.data ?? []).length > 0}
					fallback={<p class="hint">{m.account_passkeys_empty()}</p>}
				>
					<ul class="stack" aria-label={m.account_passkeys_title()}>
						<For each={list.data}>
							{(pk) => {
								const label = () => pk.name || m.account_passkey_unnamed()
								return (
									<li class="stack list-row gap-2">
										<Show
											when={renaming() === pk.id}
											fallback={
												<div class="cluster">
													<div class="push-left">
														<p class="medium">{label()}</p>
														<Show when={pk.createdAt}>
															{(d) => (
																<p class="fine-print">
																	{m.account_passkey_created({
																		date: formatDate(d()),
																	})}
																</p>
															)}
														</Show>
													</div>
													<Button
														variant="outline"
														size="sm"
														onClick={() =>
															rename.discard(() => setRenaming(pk.id))
														}
													>
														{m.account_passkey_rename()}
													</Button>
													<ConfirmButton
														label={m.account_passkey_delete()}
														question={m.account_passkey_delete_confirm({
															name: label(),
														})}
														destructive
														onConfirm={() => onDelete(pk.id)}
													/>
												</div>
											}
										>
											<form
												ref={rename.ref}
												class="cluster"
												onSubmit={(e) => onRename(e, pk.id)}
											>
												<Input
													name="name"
													value={pk.name ?? ''}
													aria-label={m.account_passkey_name()}
													maxLength={60}
													class="grow"
													required
												/>
												<Button type="submit">{m.common_save()}</Button>
												<Button
													variant="outline"
													onClick={() =>
														rename.discard(() => setRenaming(null))
													}
												>
													{m.common_cancel()}
												</Button>
											</form>
										</Show>
									</li>
								)
							}}
						</For>
					</ul>
				</Show>
				<form ref={add.ref} class="stack" onSubmit={onAdd}>
					<Label for="passkeyName">{m.account_passkey_name()}</Label>
					<div class="cluster">
						<Input
							id="passkeyName"
							name="passkeyName"
							placeholder={m.account_passkey_name_placeholder()}
							maxLength={60}
							class="grow"
						/>
						<Button type="submit" disabled={adding()}>
							{m.account_passkey_add()}
						</Button>
					</div>
				</form>
			</div>
		</section>
	)
}
