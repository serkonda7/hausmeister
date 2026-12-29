// The bar above the pages of a scanned document: where the reader is, the way to
// any other page, and how many pages have been checked.
import type { DocumentPageRow } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, createUniqueId, For, onCleanup, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Checkbox } from '~/components/ui/checkbox'
import { Icon } from '~/components/ui/icons'

const GAP = 4
const EDGE = 8

export function DocumentNav(props: {
	pages: DocumentPageRow[]
	/** Of the PDF; not all of them have to be read yet. */
	pageCount: number
	checked: number
	/** 0 above the first page. */
	current: number
	canEdit: boolean
	nextUnchecked: number | undefined
	/** `focus`: move the keyboard focus to the page too. */
	onGo: (number: number, focus?: boolean) => void
}) {
	const shown = () => Math.max(1, props.current)
	return (
		<nav class="doc-bar" aria-label={m.bib_doc_nav()}>
			<div class="doc-bar-pages">
				<Button
					variant="ghost"
					size="icon"
					aria-label={m.bib_doc_nav_previous()}
					title={m.bib_doc_nav_previous()}
					disabled={shown() <= 1}
					onClick={() => props.onGo(shown() - 1)}
				>
					<Icon name="chevron-left" size={16} />
				</Button>
				<PagePicker
					pages={props.pages}
					pageCount={props.pageCount}
					current={shown()}
					canEdit={props.canEdit}
					onPick={(number) => props.onGo(number, true)}
				/>
				<Button
					variant="ghost"
					size="icon"
					aria-label={m.bib_doc_nav_next()}
					title={m.bib_doc_nav_next()}
					disabled={props.current >= props.pages.length}
					onClick={() => props.onGo(props.current + 1)}
				>
					<Icon name="chevron-right" size={16} />
				</Button>
			</div>
			<div class="doc-bar-checked">
				<span class="hint" role="status">
					{m.bib_doc_checked_count({ done: props.checked, total: props.pageCount })}
				</span>
				<div class="progress" aria-hidden="true">
					<div
						class="progress-bar"
						style={{ width: `${(props.checked / props.pageCount) * 100}%` }}
					/>
				</div>
			</div>
			<Show when={props.canEdit}>
				<Button
					variant="outline"
					disabled={!props.nextUnchecked}
					onClick={() => props.nextUnchecked && props.onGo(props.nextUnchecked)}
				>
					{m.bib_doc_nav_unchecked()}
				</Button>
			</Show>
		</nav>
	)
}

/** "Seite 12 von 48", which opens all pages as a grid of numbers. */
function PagePicker(props: {
	pages: DocumentPageRow[]
	pageCount: number
	current: number
	canEdit: boolean
	onPick: (number: number) => void
}) {
	const id = createUniqueId()
	const [open, setOpen] = createSignal(false)
	const [onlyUnchecked, setOnlyUnchecked] = createSignal(false)
	let trigger!: HTMLButtonElement
	let panel!: HTMLDivElement
	const pages = () => (onlyUnchecked() ? props.pages.filter((p) => !p.checked) : props.pages)

	function place() {
		const t = trigger.getBoundingClientRect()
		const left = Math.min(t.left, window.innerWidth - panel.offsetWidth - EDGE)
		panel.style.left = `${Math.max(EDGE, left)}px`
		panel.style.top = `${t.bottom + GAP}px`
	}
	// The bar moves with the page until it sticks.
	const unfollow = () => window.removeEventListener('scroll', place)
	onCleanup(unfollow)

	return (
		<>
			<Button
				ref={trigger}
				variant="ghost"
				class="doc-bar-current"
				popovertarget={id}
				aria-expanded={open()}
				aria-controls={id}
			>
				{m.bib_doc_nav_current({ number: props.current, total: props.pageCount })}
				<Icon name="chevron-down" size={16} />
			</Button>
			<div
				ref={panel}
				id={id}
				popover="auto"
				role="group"
				aria-label={m.bib_doc_nav_all()}
				tabindex={-1}
				class="menu doc-picker"
				onToggle={(e) => {
					const isOpen = (e as ToggleEvent).newState === 'open'
					setOpen(isOpen)
					if (!isOpen) return unfollow()
					place()
					window.addEventListener('scroll', place, { passive: true })
					const cell = panel.querySelector<HTMLElement>('[aria-current]')
					;(cell ?? panel).focus()
				}}
			>
				<Show when={open()}>
					<Show when={props.canEdit}>
						<Checkbox
							label={m.bib_doc_nav_only_unchecked()}
							checked={onlyUnchecked()}
							onChange={setOnlyUnchecked}
						/>
					</Show>
					<Show
						when={pages().length}
						fallback={<p class="hint">{m.bib_doc_all_checked()}</p>}
					>
						<div class="doc-picker-grid">
							<For each={pages()}>
								{(page) => (
									<button
										type="button"
										class="doc-picker-page focus-ring"
										classList={{ 'doc-picker-checked': page.checked }}
										aria-current={
											page.number === props.current ? 'page' : undefined
										}
										aria-label={
											page.checked
												? m.bib_doc_nav_page_checked({
														number: page.number,
													})
												: m.bib_doc_page({ number: page.number })
										}
										onClick={() => {
											panel.hidePopover()
											props.onPick(page.number)
										}}
									>
										{page.number}
										<Show when={page.checked}>
											<Icon name="check" size={12} />
										</Show>
									</button>
								)}
							</For>
						</div>
					</Show>
				</Show>
			</div>
		</>
	)
}
