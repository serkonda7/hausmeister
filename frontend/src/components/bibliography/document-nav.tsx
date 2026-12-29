// The bar above the pages of a scanned document: where the reader is and the way to
// any other page.
import type { DocumentPageRow } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, createUniqueId, For, onCleanup, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

const GAP = 4
const EDGE = 8

export function DocumentNav(props: {
	pages: DocumentPageRow[]
	/** Of the PDF; not all of them have to be read yet. */
	pageCount: number
	/** 0 above the first page. */
	current: number
	/** `focus`: move the keyboard focus to the page too. */
	onGo: (number: number, focus?: boolean) => void
}) {
	const shown = () => Math.max(1, props.current)
	return (
		<nav class="doc-bar" aria-label={m.bib_doc_nav()}>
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
		</nav>
	)
}

/** "Seite 12 von 48", which opens all pages as a grid of numbers. */
function PagePicker(props: {
	pages: DocumentPageRow[]
	pageCount: number
	current: number
	onPick: (number: number) => void
}) {
	const id = createUniqueId()
	const [open, setOpen] = createSignal(false)
	let trigger!: HTMLButtonElement
	let panel!: HTMLDivElement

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
					<div class="doc-picker-grid">
						<For each={props.pages}>
							{(page) => (
								<button
									type="button"
									class="doc-picker-page focus-ring"
									aria-current={
										page.number === props.current ? 'page' : undefined
									}
									aria-label={m.bib_doc_page({ number: page.number })}
									onClick={() => {
										panel.hidePopover()
										props.onPick(page.number)
									}}
								>
									{page.number}
								</button>
							)}
						</For>
					</div>
				</Show>
			</div>
		</>
	)
}
