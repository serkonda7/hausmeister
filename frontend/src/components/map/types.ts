import type { SiteShape } from 'shared/src/sites/shape'
import type { JSX } from 'solid-js'
import type { IconName } from '~/components/ui/icons'

export type MapPoint = { lat: number; lng: number }

export type MapMarker = MapPoint & {
	id: string
	/** Accessible name (`gone` and `unconfirmed` are added to it). */
	label: string
	/** A registered icon name, or any other element of about 19px. */
	icon: IconName | Exclude<JSX.Element, string>
	/** A numbered part of a place: a small square instead of a pin. */
	part?: boolean
	/** Drawn along with the marker. */
	shape?: SiteShape | null
	/** Nothing is left there: dashed grey instead of the accent. */
	gone: boolean
	/** Not chosen: grey. */
	muted?: boolean
	/** The family's own pin, not a site: teal. */
	personal?: boolean
	/** Not checked yet: amber, with a question mark on the corner. */
	unconfirmed?: boolean
	/**
	 * In an import, with a badge: `new` is only found elsewhere, `existing` is already here,
	 * `update` is here and will be changed. Replaces the badge of `unconfirmed`.
	 */
	origin?: 'new' | 'existing' | 'update'
	/** The others' distances are from here: ringed, always named and never grouped. */
	center?: boolean
	/** Written above the pin, e.g. "3,2 km". */
	distance?: string
}
