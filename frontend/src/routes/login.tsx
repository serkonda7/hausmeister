import { createFileRoute, redirect } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { authClient } from '~/lib/auth-client'
import { str } from '~/lib/search-params'

/** Only same-site paths, never protocol-relative URLs or the login page itself. */
const safeRedirect = (v: string | undefined) =>
	v?.startsWith('/') && !v.startsWith('//') && !v.startsWith('/login') ? v : '/'

export const Route = createFileRoute('/login')({
	validateSearch: (raw: Record<string, unknown>): { redirect?: string } => ({
		redirect: str(raw.redirect, 2000),
	}),
	beforeLoad: ({ context, search }) => {
		if (context.user) throw redirect({ href: safeRedirect(search.redirect) })
	},
	head: () => ({ meta: [{ title: `${m.login_title()} · ${m.app_name()}` }] }),
	component: LoginPage,
})

function LoginPage() {
	const search = Route.useSearch()
	const [error, setError] = createSignal<string | null>(null)
	const [pending, setPending] = createSignal(false)

	// Full navigation so every query and the root context start fresh.
	const done = () => window.location.assign(safeRedirect(search().redirect))

	// A disabled account answers a password sign-in like a wrong password (the
	// server does not confirm guessed passwords); login_failed says to ask an admin.
	const errorText = (status?: number) =>
		status === 429 ? m.login_rate_limited() : m.login_failed()

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const form = new FormData(e.currentTarget as HTMLFormElement)
		setPending(true)
		setError(null)
		const { error } = await authClient.signIn.username({
			username: String(form.get('username') ?? ''),
			password: String(form.get('password') ?? ''),
		})
		setPending(false)
		if (error) setError(errorText(error.status))
		else done()
	}

	async function onPasskey() {
		setError(null)
		const res = await authClient.signIn.passkey()
		if (res?.error) {
			const code = 'code' in res.error ? res.error.code : undefined
			setError(code === 'ACCOUNT_DISABLED' ? m.login_disabled() : m.login_passkey_failed())
		} else done()
	}

	return (
		<main class="auth-page">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1>{m.login_title()}</h1>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<form class="stack gap-4" onSubmit={onSubmit}>
						<div class="stack">
							<Label for="username">{m.login_username()}</Label>
							<Input
								id="username"
								name="username"
								autocomplete="username webauthn"
								autocapitalize="none"
								required
							/>
						</div>
						<div class="stack">
							<Label for="password">{m.login_password()}</Label>
							<Input
								id="password"
								name="password"
								type="password"
								autocomplete="current-password"
								required
							/>
						</div>
						<Show when={error()}>
							<p role="alert" class="error-text">
								{error()}
							</p>
						</Show>
						<Button type="submit" disabled={pending()}>
							{m.login_submit()}
						</Button>
					</form>
					<div class="divider">{m.login_or()}</div>
					<Button variant="outline" class="full-width" onClick={onPasskey}>
						{m.login_passkey()}
					</Button>
				</CardContent>
			</Card>
		</main>
	)
}
