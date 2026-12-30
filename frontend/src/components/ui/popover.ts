import { createSignal, createUniqueId, onCleanup } from 'solid-js'

const GAP = 4
const EDGE = 8

/**
 * A panel below its trigger button, in the browser's top layer and closed by Escape or a
 * click outside. Spread `trigger` on the button and `panel` on the
 * popover element, which gets the class `popover-panel`.
 * `onOpen` runs once the content is there, to set the focus.
 */
export function createPopover(onOpen: (panel: HTMLElement) => void) {
	const id = createUniqueId()
	const [open, setOpen] = createSignal(false)
	let trigger!: HTMLButtonElement
	let panel!: HTMLDivElement

	function place() {
		const t = trigger.getBoundingClientRect()
		const left = Math.min(t.left, window.innerWidth - panel.offsetWidth - EDGE)
		const top = Math.min(t.bottom + GAP, window.innerHeight - panel.offsetHeight - EDGE)
		panel.style.left = `${Math.max(EDGE, left)}px`
		panel.style.top = `${top}px`
	}
	// Errors and hints can make an open panel taller.
	const resized = new ResizeObserver(place)
	const unfollow = () => {
		resized.disconnect()
		window.removeEventListener('scroll', place)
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
			onToggle: (e: Event) => {
				const isOpen = (e as ToggleEvent).newState === 'open'
				setOpen(isOpen)
				if (!isOpen) return unfollow()
				place()
				resized.observe(panel)
				window.addEventListener('scroll', place, { passive: true })
				window.addEventListener('resize', place)
				onOpen(panel)
			},
		},
	}
}
