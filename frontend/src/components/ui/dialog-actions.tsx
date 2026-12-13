import { m } from 'shared/src/paraglide/messages'
import { type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'

export function DialogActions(props: { children: JSX.Element; onCancel?: () => void }) {
	return (
		<div class="cluster gap-2 dialog-actions">
			{props.children}
			<Show when={props.onCancel}>
				{(cancel) => (
					<Button variant="outline" onClick={cancel()}>
						{m.common_cancel()}
					</Button>
				)}
			</Show>
		</div>
	)
}
