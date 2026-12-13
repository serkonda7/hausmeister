import { m } from 'shared/src/paraglide/messages'
import { createSignal } from 'solid-js'
import { Button } from '~/components/ui/button'
import { iconOf } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export function GoogleButton(props: { invite?: string; redirect?: string; link?: boolean }) {
	const Google = iconOf('brand-google')
	const [pending, setPending] = createSignal(false)
	async function start() {
		setPending(true)
		const url = await runAction(() =>
			props.link
				? rpc.auth.linkGoogle()
				: rpc.auth.googleSignIn({ invite: props.invite, redirect: props.redirect }),
		)
		setPending(false)
		if (url) window.location.assign(url)
	}
	return (
		<Button
			class={props.link ? 'self-start' : 'full-width'}
			variant="outline"
			disabled={pending()}
			onClick={start}
		>
			<Google size={18} />
			{props.link ? m.google_link() : props.invite ? m.google_invite() : m.google_login()}
		</Button>
	)
}
