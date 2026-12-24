// The device's position for distances on the map page; asked for when the user
// wants them (or has allowed it before).
import { createSignal, onMount } from 'solid-js'
import type { Coordinates } from './position-parse'

export type PositionError = 'denied' | 'unavailable'

export function createDevicePosition() {
	const [position, setPosition] = createSignal<Coordinates>()
	const [error, setError] = createSignal<PositionError>()

	function request() {
		setError(undefined)
		if (!navigator.geolocation) return setError('unavailable')
		navigator.geolocation.getCurrentPosition(
			({ coords }) => setPosition({ lat: coords.latitude, lng: coords.longitude }),
			(e) => setError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
			{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
		)
	}
	// Without a prompt: only where the permission is already there.
	onMount(() => {
		void navigator.permissions
			?.query({ name: 'geolocation' })
			.then((p) => p.state === 'granted' && request())
			.catch(() => {})
	})

	return { position, setPosition, error, request }
}
