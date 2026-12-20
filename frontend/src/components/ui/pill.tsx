import { Pill as BasePill, type PillProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

/**
 * `Pill` from solid-components with German texts. `tone` adds the app's status
 * colours on top of the two library variants.
 */
export function Pill(props: PillProps & { tone?: 'destructive' | 'success' | 'warning' }) {
	const [local, others] = splitProps(props, ['tone', 'class'])
	return (
		<BasePill
			removeLabel={m.common_remove()}
			class={cn(local.tone && `pill-${local.tone}`, local.class)}
			{...others}
		/>
	)
}
