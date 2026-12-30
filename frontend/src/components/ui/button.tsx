import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

type Variant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link'
type Size = 'default' | 'sm' | 'lg' | 'icon'
type Variants = { variant?: Variant | null; size?: Size | null }

/** Button classes (styles in src/styles/ui.css); heights follow the control scale (44px touch, 36px desktop). */
export function buttonVariants(props: Variants = {}) {
	const { variant, size } = props
	return cn(
		'btn',
		variant && variant !== 'default' && `btn-${variant}`,
		size && size !== 'default' && `btn-${size}`,
	)
}

export type ButtonProps = ComponentProps<'button'> & Variants

/** Native button; `type` defaults to "button". For links styled as buttons use `buttonVariants`. */
export function Button(props: ButtonProps) {
	const [local, others] = splitProps(props, ['variant', 'size', 'class', 'type'])
	return (
		<button
			type={local.type ?? 'button'}
			class={cn(buttonVariants({ variant: local.variant, size: local.size }), local.class)}
			{...others}
		/>
	)
}
