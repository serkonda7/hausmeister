// A public link: one item or map entry for anyone who has the link, without an account.
// The server decides what is shown (backend/src/shares) and asks for the password if the link has one.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import { createFileRoute } from '@tanstack/solid-router'
import { errorCode } from 'shared/src/error-text'
import { formatDate } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { SHARE_PASSWORD_MAX } from 'shared/src/shares/constants'
import type { SharedContent } from 'shared/src/shares/types'
import { createSignal, Match, Show, Switch } from 'solid-js'
import { SharedItemView } from '~/components/share/shared-item'
import { SharedSiteView } from '~/components/share/shared-site'
import { Button } from '~/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { sharedPageQuery } from '~/lib/shares/queries'

export const Route = createFileRoute('/share/$token')({
	loader: async ({ context, params }) => {
		// An error (offline, throttled) is shown by the page itself.
		const page = await context.queryClient
			.ensureQueryData(sharedPageQuery(params.token))
			.catch(() => null)
		return { name: page?.state === 'open' ? page.content.name : null }
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.name ?? m.share_link()} · ${m.app_name()}` }],
	}),
	component: SharePage,
})

function SharePage() {
	const params = Route.useParams()
	const page = useQuery(() => sharedPageQuery(params().token))
	const content = () => {
		const p = page.data
		return p?.state === 'open' ? p.content : undefined
	}
	return (
		<Switch>
			<Match when={content()}>
				{(c) => (
					<main class="shared-page stack gap-4">
						<p class="fine-print">
							{m.share_page_until({
								// Expiry is the midnight after the last day.
								date: formatDate(c().expiresAt.getTime() - 1),
							})}
						</p>
						<Content token={params().token} content={c()} />
					</main>
				)}
			</Match>
			<Match when={page.data?.state === 'locked'}>
				<Unlock token={params().token} />
			</Match>
			<Match when={page.isError}>
				<Message title={m.share_link()} text={actionErrorText(page.error)} />
			</Match>
			<Match when={page.data === null}>
				<Message title={m.share_invalid_title()} text={m.share_invalid()} />
			</Match>
		</Switch>
	)
}

function Content(props: { token: string; content: SharedContent }) {
	const item = () => (props.content.kind === 'item' ? props.content : undefined)
	const site = () => (props.content.kind === 'site' ? props.content : undefined)
	return (
		<>
			<Show when={item()}>{(i) => <SharedItemView token={props.token} item={i()} />}</Show>
			<Show when={site()}>{(s) => <SharedSiteView token={props.token} site={s()} />}</Show>
		</>
	)
}

function Message(props: { title: string; text: string }) {
	return (
		<main class="auth-page">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1>{props.title}</h1>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<p role="alert">{props.text}</p>
				</CardContent>
			</Card>
		</main>
	)
}

function Unlock(props: { token: string }) {
	const qc = useQueryClient()
	const [error, setError] = createSignal<string>()
	const [busy, setBusy] = createSignal(false)

	async function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault()
		const password = String(new FormData(e.currentTarget).get('password') ?? '')
		setBusy(true)
		setError(undefined)
		try {
			await rpc.shares.unlock({ token: props.token, password })
			await qc.invalidateQueries({ queryKey: sharedPageQuery(props.token).queryKey })
		} catch (err) {
			// Expired or revoked meanwhile: the page says so.
			if (errorCode(err) === 'SHARE_NOT_FOUND')
				await qc.invalidateQueries({ queryKey: sharedPageQuery(props.token).queryKey })
			else setError(actionErrorText(err))
		} finally {
			setBusy(false)
		}
	}

	return (
		<main class="auth-page">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1>{m.share_locked_title()}</h1>
					</CardTitle>
					<p class="hint">{m.share_locked_hint()}</p>
				</CardHeader>
				<CardContent>
					<form class="stack gap-4 inline-fields" onSubmit={submit}>
						<div class="stack">
							<Label for="share-password" class="label-text">
								{m.share_password()}
							</Label>
							<Input
								id="share-password"
								name="password"
								type="password"
								autocomplete="off"
								maxLength={SHARE_PASSWORD_MAX}
								aria-invalid={error() ? true : undefined}
								aria-describedby={error() ? 'share-password-error' : undefined}
								autofocus
								required
							/>
							<Show when={error()}>
								<p id="share-password-error" role="alert" class="error-text">
									{error()}
								</p>
							</Show>
						</div>
						<Button type="submit" disabled={busy()}>
							{m.share_unlock()}
						</Button>
					</form>
				</CardContent>
			</Card>
		</main>
	)
}
