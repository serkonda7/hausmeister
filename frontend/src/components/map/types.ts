import type { JSX } from 'solid-js'
import type { IconName } from '~/components/ui/icons'

export type MapPoint = { lat: number; lng: number }

export type MapMarker = MapPoint & {
	id: string
	/** Accessible name (`gone` and `unconfirmed` are added to it). */
	label: string
	/** A registered icon name, or any other element of about 16px. */
	icon: IconName | Exclude<JSX.Element, string>
	/** Nothing is left there: dashed grey instead of filled green. */
	gone: boolean
	/** Not checked yet: an amber ring with a question mark. */
	unconfirmed?: boolean
}
