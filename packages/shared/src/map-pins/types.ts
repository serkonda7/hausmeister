import type { MapPinIcon } from './constants'

export type MapPinRow = {
	id: string
	name: string
	icon: MapPinIcon
	lat: number
	lng: number
	/** The linked location; null as well when the caller may not see it. */
	location: { id: string; name: string } | null
	version: number
	updatedAt: Date
}
