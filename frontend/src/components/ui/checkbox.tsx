import { type JSX, Show, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

type CheckboxProps = {
	id?: string
	name?: string
	class?: string
	label?: JSX.Element
	checked?: boolean
	disabled?: boolean
	onChange?: (checked: boolean) => void
}

/** Checkbox with an optional label; the whole row is the touch target. */
export function Checkbox(props: CheckboxProps) {
	const [local, others] = splitProps(props, ['class', 'label', 'onChange', 'checked'])
	return (
		<label class={cn('checkbox', local.class)}>
			<span class="checkbox-control">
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
			<Show when={local.label}>
				<span class="small">{local.label}</span>
			</Show>
		</label>
	)
}
