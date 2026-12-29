// Which page of a scanned document is on the screen, and the way to another one.
import { createSignal, onCleanup, onMount } from 'solid-js'

export const pageHeadingId = (number: number) => `doc-page-${number}`

/** A page counts as reached when it starts this far below the bar. */
const REACHED = 80
/** Frames to correct the position while pages passed on the way get their real height. */
const SETTLE_FRAMES = 20

const topLine = () =>
	Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0

/** `count`: pages in the document so far, numbered from 1 without gaps. */
export function usePagePosition(count: () => number) {
	/** 0 above the first page. */
	const [current, setCurrent] = createSignal(0)
	const section = (number: number) =>
		document.getElementById(pageHeadingId(number))?.closest('section')
	let frame = 0
	/** Where the last jump ended: the page jumped to stays current until someone scrolls, even if it is too short to reach the top. */
	let landedAt: number | undefined
	let settling = false

	function measure() {
		frame = 0
		if (settling || window.scrollY === landedAt) return
		landedAt = undefined
		const line = topLine() + REACHED
		let low = 0
		let high = count()
		while (low < high) {
			const middle = Math.ceil((low + high) / 2)
			if ((section(middle)?.getBoundingClientRect().top ?? Infinity) <= line) low = middle
			else high = middle - 1
		}
		setCurrent(low)
	}
	const onScroll = () => {
		frame ||= requestAnimationFrame(measure)
	}

	/** Scrolls until the element stays at the top: pages out of sight only have an estimated height. */
	function scrollTo(element: HTMLElement, onLanded?: () => void) {
		cancelAnimationFrame(frame)
		settling = true
		let left = SETTLE_FRAMES
		let before: number | undefined
		const step = () => {
			element.scrollIntoView({ block: 'start', behavior: 'instant' })
			const top = element.getBoundingClientRect().top + window.scrollY
			if (--left && (top !== before || left > SETTLE_FRAMES - 3)) {
				before = top
				frame = requestAnimationFrame(step)
				return
			}
			frame = 0
			settling = false
			landedAt = window.scrollY
			onLanded?.()
		}
		step()
	}

	/** `onLanded`: once it has stopped there; not called if the page does not exist. */
	function goTo(number: number, focus = false, onLanded?: () => void) {
		const target = section(number)
		if (!target) return
		setCurrent(number)
		scrollTo(target, onLanded)
		if (focus) document.getElementById(pageHeadingId(number))?.focus({ preventScroll: true })
	}

	onMount(() => {
		window.addEventListener('scroll', onScroll, { passive: true })
		onScroll()
	})
	onCleanup(() => {
		window.removeEventListener('scroll', onScroll)
		cancelAnimationFrame(frame)
	})
	return { current, goTo }
}
