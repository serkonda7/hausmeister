import { useNavigate } from '@tanstack/solid-router'
import { createSignal } from 'solid-js'

/** State of a search box that opens the items list with the typed text. */
export function useQuickSearch() {
	const navigate = useNavigate()
	const [q, setQ] = createSignal('')
	const onSubmit = (e: SubmitEvent) => {
		e.preventDefault()
		const text = q().trim()
		void navigate({ to: '/items', search: (text ? { q: text } : {}) as never })
	}
	return { q, setQ, onSubmit }
}
