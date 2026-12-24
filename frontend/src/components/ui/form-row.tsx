import { m } from 'shared/src/paraglide/messages'
import { type JSX, Show } from 'solid-js'
import { cn } from '~/lib/cn'

/** The star after a required field's label, read out as a word. */
export function RequiredMark() {
	return (
		<>
			<span aria-hidden="true" class="danger">
				{' '}
				*
			</span>
			<span class="sr-only"> ({m.field_required_mark()})</span>
		</>
	)
}

/** Label, control, optional hint and error, wired with aria-describedby. */
export function FormRow(props: {
	id: string
	label: string
	hint?: string
	error?: string
	required?: boolean
	class?: string
	children: (a: {
		id: string
		required?: boolean
		'aria-describedby'?: string
		'aria-invalid'?: boolean
	}) => JSX.Element
}) {
	const hintId = () => `${props.id}-hint`
	const errId = () => `${props.id}-error`
	const describedBy = () =>
		[props.hint ? hintId() : '', props.error ? errId() : ''].filter(Boolean).join(' ') ||
		undefined
	return (
		<div class={cn('stack', props.class)}>
			<label for={props.id} class="label-text">
				{props.label}
				<Show when={props.required}>
					<RequiredMark />
				</Show>
			</label>
			{props.children({
				get id() {
					return props.id
				},
				get required() {
					return props.required
				},
				get 'aria-describedby'() {
					return describedBy()
				},
				get 'aria-invalid'() {
					return props.error ? true : undefined
				},
			})}
			<Show when={props.hint}>
				<p id={hintId()} class="hint">
					{props.hint}
				</p>
			</Show>
			<Show when={props.error}>
				<p id={errId()} class="error-text medium">
					{props.error}
				</p>
			</Show>
		</div>
	)
}
