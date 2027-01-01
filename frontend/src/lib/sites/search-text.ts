// The text of a search box whose `q` lives in the URL: the URL follows after a short pause.
import { createEffect, createSignal, on, onCleanup, untrack } from 'solid-js'

export function createSearchText(
	q: () => string | undefined,
	onApply: (q: string | undefined) => void,
	/** Text that never becomes `q`: it stays in the box when `q` is emptied. */
	standsAlone?: (text: string) => boolean,
) {
	const [text, setText] = createSignal(untrack(q) ?? '')
	createEffect(
		on(
			q,
			(q) => {
				if (!q && standsAlone?.(text())) return
				if ((q ?? '') !== text().trim()) setText(q ?? '')
			},
			{ defer: true },
		),
	)
	let timer: ReturnType<typeof setTimeout> | undefined
	onCleanup(() => clearTimeout(timer))
	const apply = () => {
		clearTimeout(timer)
		onApply(text().trim() || undefined)
	}
	return {
		text,
		apply,
		input: (value: string) => {
			setText(value)
			clearTimeout(timer)
			timer = setTimeout(apply, 300)
		},
		/** Empties the box only; the caller changes the URL. */
		clear: () => {
			clearTimeout(timer)
			setText('')
		},
	}
}
