import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export const inputClass =
	'flex h-(--control-height) w-full rounded-md border border-input bg-background px-3 py-1.5 text-(length:--control-font-size) ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive'

/** Plain input; pair with <Label for=...>. Sized by the control scale in app.css (16px text on touch screens avoids zoom). */
export function Input(props: ComponentProps<'input'>) {
	const [local, others] = splitProps(props, ['class', 'type'])
	return <input type={local.type ?? 'text'} class={cn(inputClass, local.class)} {...others} />
}
