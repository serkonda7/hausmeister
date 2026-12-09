import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export const inputClass = 'input'

/** Plain input; pair with <Label for=...>. Sized by the control scale (src/styles/ui.css) (16px text on touch screens avoids zoom). */
export function Input(props: ComponentProps<'input'>) {
	const [local, others] = splitProps(props, ['class', 'type'])
	return <input type={local.type ?? 'text'} class={cn(inputClass, local.class)} {...others} />
}
