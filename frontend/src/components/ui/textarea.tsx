import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export function Textarea(props: ComponentProps<'textarea'>) {
	const [local, others] = splitProps(props, ['class'])
	return <textarea class={cn('textarea', local.class)} {...others} />
}
