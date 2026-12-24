import { Textarea } from '~/components/ui/textarea'

/** The optional message of a loan, request or transfer. */
export function NoteField(props: {
	id: string
	label: string
	value: string
	onInput: (v: string) => void
}) {
	return (
		<div class="stack">
			<label for={props.id} class="label-text">
				{props.label}
			</label>
			<Textarea
				id={props.id}
				rows={2}
				maxLength={500}
				value={props.value}
				onInput={(e) => props.onInput(e.currentTarget.value)}
			/>
		</div>
	)
}
