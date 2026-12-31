import { createSignal, createUniqueId, onCleanup } from 'solid-js'

const GAP = 4
const EDGE = 8

/**
 * A panel below its trigger button, in the browser's top layer and closed by Escape or a
 * click outside. Spread `trigger` on the button and `panel` on the
 * popover element, which gets the class `popover-panel`.
 * `onOpen` runs once the content is there, to set the focus. With `align: 'end'` the
 * right edges line up instead of the left ones.
 */
export function createPopover(
	onOpen: (panel: HTMLElement) => void,
	align: 'start' | 'end' = 'start',
) {
	const id = createUniqueId()
	const [open, setOpen] = createSignal(false)
	let trigger!: HTMLButtonElement
	let panel!: HTMLDivElement

	function place() {
		const t = trigger.getBoundingClientRect()
		const start = align === 'end' ? t.right - panel.offsetWidth : t.left
		const left = Math.min(start, window.innerWidth - panel.offsetWidth - EDGE)
		const top = Math.min(t.bottom + GAP, window.innerHeight - panel.offsetHeight - EDGE)
		panel.style.left = `${Math.max(EDGE, left)}px`
		panel.style.top = `${top}px`
	}
	// Errors and hints can make an open panel taller.
	const resized = new ResizeObserver(place)
	const unfollow = () => {
		resized.disconnect()
		window.removeEventListener('scroll', place, true)
		window.removeEventListener('resize', place)
	}
	onCleanup(unfollow)

	return {
		open,
		close: () => panel.hidePopover(),
		trigger: {
			ref: (el: HTMLButtonElement) => {
				trigger = el
			},
			popovertarget: id,
			'aria-controls': id,
			get 'aria-expanded'() {
				return open()
			},
		},
		panel: {
			ref: (el: HTMLDivElement) => {
				panel = el
			},
			id,
			popover: 'auto' as const,
			role: 'group' as const,
			tabindex: -1,
			// Native: a dialog around it would close on Escape, too.
			'on:keydown': (e: KeyboardEvent) => {
				if (e.key !== 'Escape' || e.isComposing) return
				e.preventDefault()
				e.stopPropagation()
				panel.hidePopover()
			},
			onToggle: (e: Event) => {
				const isOpen = (e as ToggleEvent).newState === 'open'
				setOpen(isOpen)
				if (!isOpen) return unfollow()
				place()
				resized.observe(panel)
				// Also when the trigger scrolls in a dialog.
				window.addEventListener('scroll', place, { passive: true, capture: true })
				window.addEventListener('resize', place)
				onOpen(panel)
			},
		},
	}
}
