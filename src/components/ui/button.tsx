import { cva, type VariantProps } from 'class-variance-authority'
import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export const buttonVariants = cva(
	'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
	{
		variants: {
			variant: {
				default:
					'bg-primary-solid text-primary-solid-foreground hover:bg-primary-solid-hover',
				destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
				outline:
					'border border-input bg-background hover:bg-accent hover:text-accent-foreground',
				secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
				ghost: 'hover:bg-accent hover:text-accent-foreground',
				link: 'text-primary underline-offset-4 hover:underline',
			},
			size: {
				// Heights follow the control scale in app.css (44px touch, 36px desktop).
				default: 'h-(--control-height) px-4',
				sm: 'h-(--control-height-sm) px-3',
				lg: 'h-(--control-height) px-5',
				icon: 'size-(--control-height)',
			},
		},
		defaultVariants: { variant: 'default', size: 'default' },
	},
)

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants>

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
