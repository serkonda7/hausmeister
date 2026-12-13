import { queryOptions, useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link } from '@tanstack/solid-router'
import { errorCode, errorText } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Match, Show, Switch } from 'solid-js'
import { GoogleButton } from '~/components/google-button'
import { Button, buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { roleLabel } from '~/lib/labels'
import { rpc } from '~/lib/rpc'

type InviteState =
	| { kind: 'valid'; role: Parameters<typeof roleLabel>[0]; minLength: number; google: boolean }
	| { kind: 'invalid' }

const inviteQuery = (token: string) =>
	queryOptions({
		queryKey: ['invite', token],
		queryFn: async (): Promise<InviteState> => {
			try {
				const r = await rpc.invites.get({ token })
				return r ? { kind: 'valid', ...r } : { kind: 'invalid' }
			} catch {
				// Throttled or malformed: same friendly message as an invalid link.
				return { kind: 'invalid' }
			}
		},
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	})

// Public page (not under _authed): the invitee has no account yet.
export const Route = createFileRoute('/invite/$token')({
	loader: ({ context, params }) => context.queryClient.ensureQueryData(inviteQuery(params.token)),
	head: () => ({ meta: [{ title: `${m.invite_title()} · ${m.app_name()}` }] }),
	component: InvitePage,
})

function InvitePage() {
	const params = Route.useParams()
	const invite = useQuery(() => inviteQuery(params().token))
	const [error, setError] = createSignal<string | null>(null)
	const [pending, setPending] = createSignal(false)
	const [usedUp, setUsedUp] = createSignal(false)

	async function onSubmit(e: SubmitEvent) {
		e.preventDefault()
		const form = new FormData(e.currentTarget as HTMLFormElement)
		const password = String(form.get('password') ?? '')
		if (password !== String(form.get('password2') ?? '')) {
			setError(m.auth_error_password_mismatch())
			return
		}
		setPending(true)
		setError(null)
		try {
			await rpc.invites.accept({
				token: params().token,
				username: String(form.get('username') ?? ''),
				displayName: String(form.get('displayName') ?? ''),
				password,
			})
			// Signed in by the server; full navigation so the root context reloads.
			window.location.assign('/')
		} catch (err) {
			setPending(false)
			if (errorCode(err) === 'INVITE_INVALID') setUsedUp(true)
			else setError(errorText(err))
		}
	}

	const valid = () => {
		const d = invite.data
		return d?.kind === 'valid' && !usedUp() ? d : null
	}

	return (
		<main class="auth-page">
			<h1 class="page-title">{m.app_name()}</h1>
			<Card>
				<Switch>
					<Match when={valid()}>
						{(inv) => (
							<>
								<CardHeader>
									<CardTitle>
										<h2>{m.invite_title()}</h2>
									</CardTitle>
									<p class="hint">
										{m.invite_intro({ role: roleLabel(inv().role) })}
									</p>
								</CardHeader>
								<CardContent>
									<Show when={inv().google}>
										<div class="stack gap-2">
											<GoogleButton invite={params().token} />
											<p class="fine-print">{m.google_invite_hint()}</p>
										</div>
										<div class="divider">{m.login_or()}</div>
									</Show>
									<form class="stack gap-4" onSubmit={onSubmit}>
										<div class="stack">
											<Label for="displayName">{m.auth_display_name()}</Label>
											<Input
												id="displayName"
												name="displayName"
												autocomplete="name"
												maxLength={60}
												required
											/>
										</div>
										<div class="stack">
											<Label for="username">{m.login_username()}</Label>
											<Input
												id="username"
												name="username"
												autocomplete="username"
												autocapitalize="none"
												spellcheck={false}
												aria-describedby="username-hint"
												required
											/>
											<p id="username-hint" class="fine-print">
												{m.auth_username_hint()}
											</p>
										</div>
										<div class="stack">
											<Label for="password">{m.login_password()}</Label>
											<Input
												id="password"
												name="password"
												type="password"
												autocomplete="new-password"
												minLength={inv().minLength}
												maxLength={128}
												aria-describedby="password-hint"
												required
											/>
											<p id="password-hint" class="fine-print">
												{m.invite_password_hint({ min: inv().minLength })}
											</p>
										</div>
										<div class="stack">
											<Label for="password2">
												{m.auth_password_repeat()}
											</Label>
											<Input
												id="password2"
												name="password2"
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
										<Button type="submit" disabled={pending()}>
											{m.invite_submit()}
										</Button>
									</form>
								</CardContent>
							</>
						)}
					</Match>
					<Match when={invite.data && !valid()}>
						<CardHeader>
							<CardTitle>
								<h2>{m.invite_invalid_title()}</h2>
							</CardTitle>
						</CardHeader>
						<CardContent class="stack gap-4">
							<p role="alert">{m.invite_invalid()}</p>
							<Link to="/login" class={buttonVariants({ variant: 'outline' })}>
								{m.invite_to_login()}
							</Link>
						</CardContent>
					</Match>
				</Switch>
			</Card>
		</main>
	)
}
