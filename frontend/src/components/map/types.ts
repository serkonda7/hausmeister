import type { JSX } from 'solid-js'
import type { IconName } from '~/components/ui/icons'

export type MapPoint = { lat: number; lng: number }

/** visited = filled green, planned = amber outline, gone = dashed grey. */
export type MapStatus = 'visited' | 'planned' | 'gone'

export type MapMarker = MapPoint & {
	id: string
	/** Accessible name (the status is added to it). */
	label: string
	/** A registered icon name, or any other element of about 16px. */
	icon: IconName | Exclude<JSX.Element, string>
	status: MapStatus
	/** Leaves the status out of the accessible name. */
	hideStatus?: boolean
}

/** One stop of a route, shown with its position in the list (1, 2, …). */
export type MapRouteStop = MapPoint & { id: string; label: string }
