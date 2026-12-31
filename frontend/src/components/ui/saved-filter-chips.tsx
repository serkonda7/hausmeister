import { m } from 'shared/src/paraglide/messages'
// The saved filters that fit on one line, as chips (saved-filter-fields.tsx).
import type { SavedFilter } from 'shared/src/saved-filters'
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { cn } from '~/lib/cn'

/** More than fit on the line of any dialog. */
const MAX_CHIPS = 12

export function SavedFilterChips(props: {
	/** All of them, the first ones first. */
	filters: SavedFilter[]
	/** The name of the one in effect. */
	applied: string | undefined
	/** The name of the one in effect until something was changed. */
	changed: string | undefined
	onPick: (filter: SavedFilter) => void
	/** How many have no visible chip. */
	onHidden: (count: number) => void
	/** The one in effect has no visible chip. */
	onActiveHidden: (name: string) => void
}) {
	const [fitting, setFitting] = createSignal(MAX_CHIPS)
	const chips = () => props.filters.slice(0, MAX_CHIPS)
	let list!: HTMLUListElement

	/** Chips that don't fit wrap to lines the list clips. */
	function measure() {
		const rows = Array.from(list.children, (el) => (el as HTMLElement).offsetTop)
		const wrapped = rows.findIndex((top) => top > (rows[0] ?? 0))
		const fit = wrapped < 0 ? rows.length : wrapped
		setFitting(fit)
		props.onHidden(props.filters.length - fit)
		const active = props.applied ?? props.changed
		const at = props.filters.findIndex((f) => f.name === active)
		if (active && at >= fit) props.onActiveHidden(active)
	}
	onMount(() => {
		const resized = new ResizeObserver(measure)
		resized.observe(list)
		onCleanup(() => resized.disconnect())
	})
	// The state changes how wide a chip is.
	createEffect(() => {
		void [props.filters, props.applied, props.changed]
		measure()
	})

	return (
		<ul ref={list} class="cluster grow saved-filter-chips">
			<For each={chips()}>
				{(f, i) => (
					<li class={cn(i() >= fitting() && 'saved-filter-clipped')}>
						<Button
							variant="outline"
							class={cn(
								'saved-filter',
								f.name === props.changed && 'saved-filter-changed',
							)}
							aria-pressed={f.name === props.applied}
							title={f.name}
							onClick={() => props.onPick(f)}
						>
							<Show when={f.name === props.applied}>
								<Icon name="check" size={16} />
							</Show>
							<span class="truncate">{f.name}</span>
							<Show when={f.name === props.changed}>
								<span class="no-shrink">· {m.filter_table_saved_changed()}</span>
							</Show>
						</Button>
					</li>
				)}
			</For>
		</ul>
	)
}
