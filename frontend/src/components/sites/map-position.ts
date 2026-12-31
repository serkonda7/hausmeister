// The device's position for distances on the map page; asked for only where the user
// has allowed it before, otherwise the map's "my location" button provides it.
import { createSignal, onMount } from 'solid-js'
import type { Coordinates } from './position-parse'

export function createDevicePosition() {
	const [position, setPosition] = createSignal<Coordinates>()

	// Without a prompt: only where the permission is already there.
	onMount(() => {
		void navigator.permissions
			?.query({ name: 'geolocation' })
			.then((p) => {
				if (p.state !== 'granted') return
				navigator.geolocation?.getCurrentPosition(
					({ coords }) => setPosition({ lat: coords.latitude, lng: coords.longitude }),
					() => {},
					{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
				)
			})
			.catch(() => {})
	})

	return { position, setPosition }
}
