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
		<label
			class={cn(
				'flex items-center gap-2 has-disabled:opacity-50 has-disabled:cursor-not-allowed',
				local.class,
			)}
		>
			<span class="relative flex size-5 shrink-0">
				<input
					type="checkbox"
					class="peer size-5 appearance-none rounded-sm border border-primary checked:border-primary-solid checked:bg-primary-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
					checked={!!local.checked}
					onChange={(e) => local.onChange?.(e.currentTarget.checked)}
					{...others}
				/>
				<svg
					viewBox="0 0 24 24"
					class="pointer-events-none absolute inset-0.5 hidden size-4 text-primary-solid-foreground peer-checked:block"
					fill="none"
					stroke="currentColor"
					stroke-width="3"
					aria-hidden="true"
				>
					<path d="M5 12l5 5L20 7" />
				</svg>
			</span>
			<Show when={local.label}>
				<span class="text-sm">{local.label}</span>
			</Show>
		</label>
	)
}
