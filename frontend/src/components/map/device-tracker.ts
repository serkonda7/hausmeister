// Follows the device on a map: its position as it moves and the direction it points to.
import { onCleanup } from 'solid-js'
import type { MapPoint } from './types'

/** Safari's additions, which the DOM types lack. */
type SafariOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number }
type SafariOrientation = { requestPermission?: () => Promise<PermissionState> }

const turn = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360

/** Where the top of the screen points, in degrees clockwise from north; undefined without a compass. */
export function compassHeading(
	e: Pick<SafariOrientationEvent, 'absolute' | 'alpha' | 'beta' | 'webkitCompassHeading'>,
	screenAngle: number,
): number | undefined {
	const safari = e.webkitCompassHeading
	if (safari !== undefined) return safari < 0 ? undefined : turn(safari + screenAngle)
	// A relative angle starts anywhere, not at north.
	if (!e.absolute || e.alpha === null) return undefined
	// Tilted beyond upright, the top edge points backwards.
	const flipped = Math.abs(e.beta ?? 0) > 90 ? 180 : 0
	return turn(screenAngle - e.alpha + flipped)
}

export function createDeviceTracker(options: {
	/** The first position after each `start`. */
	onFound: (point: MapPoint) => void
	/** Every position and turn; `heading` is where the device points or else moves, if known. */
	onChange: (point: MapPoint, heading: number | undefined) => void
	/** No position after `start`, or no longer allowed. */
	onFailed: () => void
}) {
	let active = false
	let searching = false
	let watch: number | undefined
	let point: MapPoint | undefined
	let compass: number | undefined
	let course: number | undefined

	const report = () => point && options.onChange(point, compass ?? course)

	function onOrientation(e: DeviceOrientationEvent) {
		const heading = compassHeading(e, screen.orientation?.angle ?? 0)
		if (heading === undefined || heading === compass) return
		compass = heading
		report()
	}

	function pause() {
		if (watch !== undefined) navigator.geolocation.clearWatch(watch)
		watch = undefined
		removeEventListener('deviceorientationabsolute', onOrientation)
		removeEventListener('deviceorientation', onOrientation)
	}

	function resume() {
		pause()
		// Chrome reports north only in the first event, Safari only in the second.
		addEventListener('deviceorientationabsolute', onOrientation)
		addEventListener('deviceorientation', onOrientation)
		watch = navigator.geolocation.watchPosition(
			({ coords }) => {
				point = { lat: coords.latitude, lng: coords.longitude }
				// Null or NaN while standing still.
				course = Number.isFinite(coords.heading) ? turn(coords.heading!) : undefined
				report()
				if (!searching) return
				searching = false
				options.onFound(point)
			},
			(e) => {
				const denied = e.code === e.PERMISSION_DENIED
				if (denied) stop()
				// A gap later on is no failure: the watch goes on.
				if (searching || denied) options.onFailed()
				searching = false
			},
			{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
		)
	}

	function stop() {
		active = false
		pause()
	}

	// GPS costs battery: only while the map can be seen.
	const onVisibility = () => {
		if (!active) return
		if (document.hidden) pause()
		else resume()
	}
	document.addEventListener('visibilitychange', onVisibility)
	onCleanup(() => {
		document.removeEventListener('visibilitychange', onVisibility)
		stop()
	})

	return {
		/** Call it from a click: Safari asks for the compass only then. Again: searches anew. */
		start() {
			if (!navigator.geolocation) return options.onFailed()
			if (typeof DeviceOrientationEvent !== 'undefined') {
				// Without it the arrow still shows the direction of movement.
				void (DeviceOrientationEvent as SafariOrientation)
					.requestPermission?.()
					.catch(() => {})
			}
			active = true
			searching = true
			resume()
		},
	}
}
