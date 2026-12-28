import type { MapPinIcon } from 'shared/src/map-pins/constants'
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import type { MapMarker } from '~/components/map/types'

export const mapPinIconLabel = (i: MapPinIcon): string =>
	({
		home: m.mappin_icon_home,
		heart: m.mappin_icon_heart,
		user: m.mappin_icon_user,
		building: m.mappin_icon_building,
		briefcase: m.mappin_icon_briefcase,
		school: m.mappin_icon_school,
		stethoscope: m.mappin_icon_stethoscope,
		'shopping-cart': m.mappin_icon_shopping_cart,
		'tools-kitchen-2': m.mappin_icon_tools_kitchen,
		plant: m.mappin_icon_plant,
		car: m.mappin_icon_car,
		star: m.mappin_icon_star,
		'map-pin': m.mappin_icon_map_pin,
	})[i]()

export const pinMarker = (pin: MapPinRow): MapMarker => ({
	id: pin.id,
	lat: pin.lat,
	lng: pin.lng,
	label: pin.name,
	icon: pin.icon,
	gone: false,
	personal: true,
})
