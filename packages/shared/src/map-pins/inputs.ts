// Input schemas of the map pin procedures.
import '../arktype.config'
import { type } from 'arktype'
import { idSchema } from '../items/inputs'
import { MAP_PIN_ICONS, MAP_PIN_NAME_MAX } from './constants'

const version = type('number.safe & number.integer >= 1')
const pinFields = {
	name: type('string.trim').to(`1 <= string <= ${MAP_PIN_NAME_MAX}`),
	icon: type.enumerated(...MAP_PIN_ICONS),
	lat: type('-90 <= number <= 90'),
	lng: type('-180 <= number <= 180'),
	locationId: idSchema.or('null'),
}

export const createMapPinInput = type({
	name: pinFields.name,
	icon: pinFields.icon,
	lat: pinFields.lat,
	lng: pinFields.lng,
	'locationId?': pinFields.locationId,
})
export type CreateMapPinInput = typeof createMapPinInput.inferIn

/** A patch: only the fields present are changed. */
export const updateMapPinInput = type({
	id: idSchema,
	version,
	'name?': pinFields.name,
	'icon?': pinFields.icon,
	'lat?': pinFields.lat,
	'lng?': pinFields.lng,
	'locationId?': pinFields.locationId,
})
export type UpdateMapPinInput = typeof updateMapPinInput.inferIn

export const mapPinRefInput = type({ id: idSchema, version })
export type MapPinRefInput = typeof mapPinRefInput.inferIn
