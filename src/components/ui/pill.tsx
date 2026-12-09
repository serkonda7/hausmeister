import { Pill as BasePill, type PillProps } from '@serkonda7/solid-components'
import { splitProps } from 'solid-js'
import { cn } from '~/lib/cn'
import { m } from '~/paraglide/messages'

/**
 * `Pill` from solid-components with German texts. `tone` adds the app's status
 * colours on top of the two library variants.
 */
export function Pill(props: PillProps & { tone?: 'destructive' | 'success' }) {
	const [local, others] = splitProps(props, ['tone', 'class'])
	return (
		<BasePill
			removeLabel={m.common_remove()}
			class={cn(local.tone && `pill-${local.tone}`, local.class)}
			{...others}
		/>
	)
}
