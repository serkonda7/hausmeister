// The left edge of the drawer: drag it or use the arrow keys to change the width.
import { m } from 'shared/src/paraglide/messages'
import { createRenderEffect, createSignal, onMount } from 'solid-js'

const WIDTH_KEY = 'hm.bibliography.drawerWidth'
/** In rem, like the rest of the layout. */
const MIN = 26
const DEFAULT = 30
const MAX = 48

const clamp = (width: number, max = MAX) => Math.max(MIN, Math.min(width, max))
const remSize = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize)

function readWidth() {
	try {
		const saved = Number.parseFloat(localStorage.getItem(WIDTH_KEY) ?? '')
		if (Number.isFinite(saved)) return clamp(saved)
	} catch {
		// Storage blocked: the default width.
	}
	return DEFAULT
}

function saveWidth(width: number) {
	try {
		localStorage.setItem(WIDTH_KEY, String(width))
	} catch {
		// Storage blocked or full: the width lasts until the drawer closes.
	}
}

/** Goes inside the drawer's `Modal`, which has no prop for its width. */
export function DrawerResize() {
	let handle!: HTMLDivElement
	const [width, setWidth] = createSignal(readWidth())
	let drag: { x: number; width: number } | undefined

	/** What is on screen: a small window shows less than the chosen width. */
	const shownWidth = () => handle.closest('dialog')!.getBoundingClientRect().width / remSize()
	const resize = (next: number) =>
		setWidth(
			Math.round(clamp(next, Math.min(MAX, window.innerWidth / remSize() - 2)) * 10) / 10,
		)

	onMount(() => {
		const dialog = handle.closest('dialog')!
		createRenderEffect(() => dialog.style.setProperty('--modal-drawer-width', `${width()}rem`))
	})

	const onKeyDown = (e: KeyboardEvent) => {
		const next = {
			ArrowLeft: () => shownWidth() + 1,
			ArrowRight: () => shownWidth() - 1,
			Home: () => MIN,
			End: () => MAX,
		}[e.key]
		if (!next) return
		e.preventDefault()
		saveWidth(resize(next()))
	}

	return (
		<div
			ref={handle}
			class="entry-drawer-resize"
			role="separator"
			tabindex="0"
			aria-orientation="vertical"
			aria-label={m.bib_drawer_resize()}
			aria-valuemin={MIN}
			aria-valuemax={MAX}
			aria-valuenow={width()}
			onKeyDown={onKeyDown}
			onPointerDown={(e) => {
				if (e.button !== 0) return
				e.preventDefault()
				handle.setPointerCapture(e.pointerId)
				drag = { x: e.clientX, width: shownWidth() }
			}}
			onPointerMove={(e) => {
				if (drag) resize(drag.width + (drag.x - e.clientX) / remSize())
			}}
			onLostPointerCapture={() => {
				// A click alone keeps the width that a small window cuts off.
				if (drag) saveWidth(width())
				drag = undefined
			}}
		/>
	)
}
