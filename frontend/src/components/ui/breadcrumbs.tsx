import { m } from 'shared/src/paraglide/messages'
import { type JSX, Show } from 'solid-js'
import { cn } from '~/lib/cn'

export function Breadcrumbs(props: { label?: string; class?: string; children: JSX.Element }) {
	return (
		<nav aria-label={props.label ?? m.item_breadcrumbs()} class={props.class}>
			<ol class="cluster gap-1">{props.children}</ol>
		</nav>
	)
}

/** One step; every step but the `first` starts with a separator. */
export function BreadcrumbItem(props: {
	first?: boolean
	/** The page itself: plain text instead of a link. */
	current?: boolean
	class?: string
	children: JSX.Element
}) {
	return (
		<li class={cn('row gap-1 breadcrumb', props.class)}>
			<Show when={!props.first}>
				<span aria-hidden="true" class="muted">
					›
				</span>
			</Show>
			<Show when={props.current} fallback={props.children}>
				<span aria-current="page" class="break">
					{props.children}
				</span>
			</Show>
		</li>
	)
}
