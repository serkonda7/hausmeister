// A modal with one plain form. The fields are uncontrolled and named; `onSubmit`
// reads them from the FormData and answers whether to close. Closing with changes
// asks first. Labels sit beside their inputs (.inline-fields).
import { batch, createSignal, type JSX, onMount, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { DialogActions } from '~/components/ui/dialog-actions'
import { focusFirstField, Modal } from '~/components/ui/modal'
import { useChangeScope, useFormChanges } from '~/components/unsaved-changes'

/** A second submit button that saves and goes on in the open dialog. */
export type NextStep = {
	label: string
	/** Shows what comes next; the form then starts afresh. */
	go: () => void
}

type Props = {
	open: boolean
	onClose: () => void
	title: string
	/** Of the dialog, e.g. `wide-dialog`. */
	class?: string
	submitLabel: string
	busy?: boolean
	next?: NextStep
	onSubmit: (data: FormData) => Promise<boolean>
	children: JSX.Element
}

/** A string field of a submitted form, trimmed. */
export const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()

function Body(
	props: Props & { onCancel: () => void; onNext: (step: NextStep) => void; focus: boolean },
) {
	const changes = useFormChanges()
	let form!: HTMLFormElement
	onMount(() => {
		if (props.focus) focusFirstField(form)
	})
	return (
		<form
			ref={(element) => {
				form = element
				changes.ref(element)
			}}
			class="stack gap-3 inline-fields"
			onSubmit={async (e) => {
				e.preventDefault()
				const submitter = e.submitter as HTMLButtonElement | null
				// Read before saving, which can reorder the list the next one comes from.
				const next = submitter?.value === 'next' ? props.next : undefined
				if (!(await props.onSubmit(new FormData(e.currentTarget)))) return
				if (next) props.onNext(next)
				else props.onClose()
			}}
		>
			{props.children}
			<DialogActions onCancel={props.onCancel}>
				<Button type="submit" disabled={props.busy}>
					{props.submitLabel}
				</Button>
				<Show when={props.next}>
					{(next) => (
						<Button
							type="submit"
							name="then"
							value="next"
							variant="secondary"
							class="save-next"
							disabled={props.busy}
						>
							{next().label}
						</Button>
					)}
				</Show>
			</DialogActions>
		</form>
	)
}

export function FormDialog(props: Props) {
	const { Scope, discard } = useChangeScope()
	const close = () => discard(props.onClose)
	/** Each one mounts a fresh form. */
	const [round, setRound] = createSignal(1)
	const goOn = (step: NextStep) =>
		batch(() => {
			step.go()
			setRound((n) => n + 1)
		})
	return (
		<Modal open={props.open} onClose={close} title={props.title} class={props.class}>
			<Show when={props.open}>
				<Scope>
					<Show when={round()} keyed>
						{(n) => <Body {...props} onCancel={close} onNext={goOn} focus={n > 1} />}
					</Show>
				</Scope>
			</Show>
		</Modal>
	)
}
