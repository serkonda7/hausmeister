// A modal with one plain form. The fields are uncontrolled and named; `onSubmit`
// reads them from the FormData and answers whether to close. Closing with changes
// asks first. Labels sit beside their inputs (.inline-fields).
import { type JSX, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { Modal } from '~/components/ui/modal'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'

type Props = {
	open: boolean
	onClose: () => void
	title: string
	/** Of the dialog, e.g. `wide-dialog`. */
	class?: string
	submitLabel: string
	busy?: boolean
	onSubmit: (data: FormData) => Promise<boolean>
	children: JSX.Element
}

/** A string field of a submitted form, trimmed. */
export const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()

function Body(props: Props & { onCancel: () => void }) {
	const changes = useFormChanges()
	return (
		<form
			ref={changes.ref}
			class="stack gap-3 inline-fields"
			onSubmit={async (e) => {
				e.preventDefault()
				if (await props.onSubmit(new FormData(e.currentTarget))) props.onClose()
			}}
		>
			{props.children}
			<DialogActions onCancel={props.onCancel}>
				<Button type="submit" disabled={props.busy}>
					{props.submitLabel}
				</Button>
			</DialogActions>
		</form>
	)
}

export function FormDialog(props: Props) {
	const { Scope, discard } = useChangeScope()
	const close = () => discard(props.onClose)
	return (
		<Modal open={props.open} onClose={close} title={props.title} class={props.class}>
			<Show when={props.open}>
				<Scope>
					<Body {...props} onCancel={close} />
				</Scope>
			</Show>
		</Modal>
	)
}
