import type { JSX } from 'solid-js'
import type { IconName } from '~/components/ui/icons'

export type MapPoint = { lat: number; lng: number }

export type MapMarker = MapPoint & {
	id: string
	/** Accessible name (`gone` and `unconfirmed` are added to it). */
	label: string
	/** A registered icon name, or any other element of about 16px. */
	icon: IconName | Exclude<JSX.Element, string>
	/** A numbered part of a place: a small square instead of a pin. */
	part?: boolean
	/** Nothing is left there: dashed grey instead of filled green. */
	gone: boolean
	/** The family's own pin, not a site: blue. */
	personal?: boolean
	/** Not checked yet: an amber question mark on the corner. */
	unconfirmed?: boolean
}
