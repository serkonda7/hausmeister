import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, redirect } from '@tanstack/solid-router'
import { loginRedirect } from 'shared/src/login-redirect'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { AreaLogo } from '~/components/area-logo'
import { GoogleButton } from '~/components/google-button'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { iconOf } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { authClient } from '~/lib/auth-client'
import { str } from '~/lib/search-params'
import { googleEnabledQuery } from '~/lib/session-query'

export const Route = createFileRoute('/login')({
	validateSearch: (raw: Record<string, unknown>): { error?: string; redirect?: string } => ({
		error: str(raw.error, 100),
		redirect: str(raw.redirect, 2000),
	}),
	loader: ({ context }) => {
		void context.queryClient.prefetchQuery(googleEnabledQuery())
	},
	beforeLoad: ({ context, search }) => {
		if (context.user) throw redirect({ href: loginRedirect(search.redirect) })
	},
	head: () => ({ meta: [{ title: `${m.login_title()} · ${m.app_name()}` }] }),
	component: LoginPage,
})

function LoginPage() {
	const Key = iconOf('key')
	const google = useQuery(googleEnabledQuery)
	const search = Route.useSearch()
	const [error, setError] = createSignal<string | null>(search().error ? m.google_failed() : null)
	const [pending, setPending] = createSignal(false)

	// Full navigation so every query and the root context start fresh.
	const done = () => window.location.assign(loginRedirect(search().redirect))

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
			<AreaLogo area="hausmeister" size={96} />
			<h1 class="page-title">{m.app_name()}</h1>
			<Card>
				<CardHeader>
					<CardTitle>
						<h2>{m.login_title()}</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<div class="stack gap-2">
						<Show when={google.data}>
							<GoogleButton redirect={search().redirect} />
						</Show>
						<Button variant="outline" class="full-width" onClick={onPasskey}>
							<Key size={18} />
							{m.login_passkey()}
						</Button>
					</div>
					<div class="divider">{m.login_or()}</div>
					<form class="stack gap-4 inline-fields" onSubmit={onSubmit}>
						<div class="stack">
							<Label class="label-text" for="username">
								{m.login_username()}
							</Label>
							<Input
								id="username"
								name="username"
								autocomplete="username webauthn"
								autocapitalize="none"
								required
							/>
						</div>
						<div class="stack">
							<Label class="label-text" for="password">
								{m.login_password()}
							</Label>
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
				</CardContent>
			</Card>
		</main>
	)
}
