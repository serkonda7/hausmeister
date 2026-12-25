import { type JSX, Show, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

type ControlProps = {
	id?: string
	name?: string
	'aria-label'?: string
	class?: string
	checked?: boolean
	disabled?: boolean
	onChange?: (checked: boolean) => void
}
type CheckboxProps = ControlProps & { label?: JSX.Element }

/** The box alone, for a caller that brings its own <label>. */
export function CheckboxControl(props: ControlProps) {
	const [local, others] = splitProps(props, ['class', 'onChange', 'checked'])
	return (
		<span class={cn('checkbox-control', local.class)}>
			<input
				type="checkbox"
				class="checkbox-box"
				checked={!!local.checked}
				onChange={(e) => local.onChange?.(e.currentTarget.checked)}
				{...others}
			/>
			<svg
				viewBox="0 0 24 24"
				class="checkbox-mark"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				aria-hidden="true"
			>
				<path d="M5 12l5 5L20 7" />
			</svg>
		</span>
	)
}

/** Checkbox with an optional label; the whole row is the touch target. */
export function Checkbox(props: CheckboxProps) {
	const [local, others] = splitProps(props, ['class', 'label'])
	return (
		<label class={cn('checkbox', local.class)}>
			<CheckboxControl {...others} />
			<Show when={local.label}>
				<span class="small">{local.label}</span>
			</Show>
		</label>
	)
}
