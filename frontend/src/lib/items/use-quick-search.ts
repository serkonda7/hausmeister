import { useNavigate } from '@tanstack/solid-router'
import { createSignal } from 'solid-js'

/** State of a search box that opens a results page (the items list by default) with the typed text. */
export function useQuickSearch(target: () => '/items' | '/spurnase/search' = () => '/items') {
	const navigate = useNavigate()
	const [q, setQ] = createSignal('')
	const onSubmit = (e: SubmitEvent) => {
		e.preventDefault()
		const text = q().trim()
		void navigate({ to: target(), search: (text ? { q: text } : {}) as never })
	}
	return { q, setQ, onSubmit }
}
