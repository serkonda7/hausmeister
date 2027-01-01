// The family's pins on the map.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { MAP_PIN_NAME_MAX } from 'shared/src/map-pins/constants'
import { createMapPinInput, updateMapPinInput } from 'shared/src/map-pins/inputs'
import { getDb } from '../../db/client'
import { createMapPin, listMapPins, updateMapPin } from '../../map-pins/service'
import { type Tool, tool } from '../tool'

const PINS_MAX = 200

const fieldHints = {
	name: `At most ${MAP_PIN_NAME_MAX} characters.`,
	lat: 'Latitude, WGS 84 decimal degrees.',
	lng: 'Longitude, WGS 84 decimal degrees.',
}
const locationHint =
	'A storage location of the household inventory the pin stands for; get the id from the inventory tools.'

export const mapPinTools: Tool[] = [
	tool({
		name: 'list_map_pins',
		title: 'Kartenpins anzeigen',
		description: `The family's own pins on the map (e.g. "Zuhause"), not historic sites: id, name, icon, position, linked location and version. Returns at most ${PINS_MAX} and the total.`,
		input: type({}),
		needs: 'map.read',
		handler: ({ ctx }) => {
			const all = listMapPins(getDb(), ctx)
			return {
				total: all.length,
				omitted: Math.max(0, all.length - PINS_MAX),
				pins: all.slice(0, PINS_MAX).map(({ updatedAt: _, ...pin }) => pin),
			}
		},
	}),
	tool({
		name: 'create_map_pin',
		title: 'Kartenpin anlegen',
		description:
			'Puts a new family pin on the map and returns its id. For historic places use create_site instead.',
		input: createMapPinInput,
		hints: { ...fieldHints, locationId: locationHint },
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => createMapPin(getDb(), ctx, data),
	}),
	tool({
		name: 'update_map_pin',
		title: 'Kartenpin ändern',
		description:
			'Changes a pin; only the given fields change. id and version come from list_map_pins; every change raises the version, and a stale one fails with a conflict.',
		input: updateMapPinInput,
		hints: {
			...fieldHints,
			version: 'As last read from list_map_pins.',
			locationId: `${locationHint} null removes the link.`,
		},
		needs: 'map.write',
		write: true,
		handler: ({ ctx, data }) => updateMapPin(getDb(), ctx, data),
	}),
]
