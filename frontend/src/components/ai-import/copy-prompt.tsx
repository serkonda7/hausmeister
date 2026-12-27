// Copies the instructions for an AI, or shows them where copying is not possible.
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Textarea } from '~/components/ui/textarea'
import { showToast } from '~/components/ui/toast'

export function CopyPrompt(props: { prompt: () => string }) {
	const [shown, setShown] = createSignal(false)

	async function copy() {
		try {
			await navigator.clipboard.writeText(props.prompt())
			showToast({ title: m.siteimport_copied(), variant: 'success' })
		} catch {
			// No clipboard without HTTPS: show the prompt instead.
			setShown(true)
			showToast({ title: m.siteimport_copy_failed(), variant: 'error' })
		}
	}

	return (
		<>
			<Button variant="secondary" class="self-start" onClick={() => void copy()}>
				<Icon name="copy" size={18} /> {m.siteimport_copy()}
			</Button>
			<Show when={shown()}>
				<Textarea
					class="siteimport-text"
					aria-label={m.siteimport_prompt_label()}
					readOnly
					value={props.prompt()}
					onFocus={(e) => e.currentTarget.select()}
				/>
			</Show>
		</>
	)
}
