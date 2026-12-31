// All saved filters in a list that opens from a button (saved-filter-fields.tsx): search,
// apply and delete them, or save a new one.
import { foldSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import type { SavedFilter } from 'shared/src/saved-filters'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { createPopover } from '~/components/ui/popover'

/** Fewer are found at a glance. */
const SEARCH_FROM = 7

export function SavedFilterList(props: {
	filters: SavedFilter[]
	/** How many have no visible chip. */
	hidden: number
	applied: string | undefined
	changed: string | undefined
	busy: boolean
	onPick: (filter: SavedFilter) => void
	onDelete: (name: string) => void
	/** Undefined if there is nothing to save. */
	onSaveNew: (() => void) | undefined
}) {
	const [query, setQuery] = createSignal('')
	const popover = createPopover((panel) => {
		// On touch screens the keyboard would cover the list.
		const field = matchMedia('(pointer: fine)').matches && panel.querySelector('input')
		;(field || panel).focus()
	}, 'end')
	const found = createMemo(() => {
		const words = foldSearchText(query()).split(/\s+/).filter(Boolean)
		return props.filters.filter((f) => {
			const name = foldSearchText(f.name)
			return words.every((word) => name.includes(word))
		})
	})
	/** Closes first: that returns the focus to the button. */
	function run(action: () => void) {
		popover.close()
		action()
	}

	return (
		<>
			<Button
				variant="ghost"
				class="no-shrink saved-filter-more"
				title={m.filter_table_saved_all()}
				{...popover.trigger}
				onClick={() => setQuery('')}
			>
				<Show when={props.hidden > 0}>
					<span class="numeric">+{props.hidden}</span>
				</Show>
				<span class="sr-only">{m.filter_table_saved_all()}</span>
				<Icon name="chevron-down" size={16} />
			</Button>
			<div
				{...popover.panel}
				aria-label={m.filter_table_saved_all()}
				class="popover-panel saved-filter-list"
			>
				<Show when={popover.open()}>
					<Show when={props.filters.length >= SEARCH_FROM}>
						<div class="saved-filter-search">
							<Input
								type="search"
								aria-label={m.filter_table_saved_search()}
								placeholder={m.filter_table_saved_search()}
								autocomplete="off"
								value={query()}
								onInput={(e) => setQuery(e.currentTarget.value)}
								onKeyDown={(e) => {
									const first = found()[0]
									if (e.key !== 'Enter' || !query().trim() || !first) return
									e.preventDefault()
									run(() => props.onPick(first))
								}}
							/>
						</div>
					</Show>
					<ul class="saved-filter-rows">
						<For
							each={found()}
							fallback={
								<li class="hint saved-filter-none" role="status">
									{m.common_no_matches()}
								</li>
							}
						>
							{(f) => (
								<li class="row gap-0">
									<Button
										variant="ghost"
										class="grow saved-filter-row"
										aria-pressed={f.name === props.applied}
										title={f.name}
										onClick={() => run(() => props.onPick(f))}
									>
										<span class="saved-filter-mark">
											<Show when={f.name === props.applied}>
												<Icon name="check" size={18} />
											</Show>
										</span>
										<span class="truncate">{f.name}</span>
										<Show when={f.name === props.changed}>
											<span class="no-shrink muted">
												· {m.filter_table_saved_changed()}
											</span>
										</Show>
									</Button>
									<Button
										variant="ghost"
										size="icon"
										class="no-shrink muted"
										aria-label={m.items_presets_delete({ name: f.name })}
										title={m.items_presets_delete({ name: f.name })}
										disabled={props.busy}
										onClick={() => run(() => props.onDelete(f.name))}
									>
										<Icon name="trash" size={16} />
									</Button>
								</li>
							)}
						</For>
					</ul>
					<Show when={props.onSaveNew}>
						{(saveNew) => (
							<div class="saved-filter-new">
								<Button
									variant="ghost"
									class="full-width saved-filter-row"
									disabled={props.busy}
									onClick={() => run(saveNew())}
								>
									<Icon name="bookmark" size={18} />
									{m.filter_table_save_new()}
								</Button>
							</div>
						)}
					</Show>
				</Show>
			</div>
		</>
	)
}
