import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

export function Label(props: ComponentProps<'label'>) {
	const [local, others] = splitProps(props, ['class'])
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: callers pass `for`
		<label class={cn('label', local.class)} {...others} />
	)
}
