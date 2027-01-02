// Whether the page is below the 40rem breakpoint, for what CSS alone can't change (menu entries).
import { createSignal, onCleanup } from 'solid-js'

export function createPhone() {
	const query = matchMedia('(width < 40rem)')
	const [phone, setPhone] = createSignal(query.matches)
	const update = () => setPhone(query.matches)
	query.addEventListener('change', update)
	onCleanup(() => query.removeEventListener('change', update))
	return phone
}
