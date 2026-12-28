// Procedures for the family's pins on the map. Permission checks live in the service.
import 'shared/src/arktype.config'
import { createMapPinInput, mapPinRefInput, updateMapPinInput } from 'shared/src/map-pins/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { createMapPin, deleteMapPin, listMapPins, updateMapPin } from './service'

export const mapPinsRpc = {
	list: procedure({}, ({ ctx }) => listMapPins(getDb(), ctx)),
	create: procedure({ input: createMapPinInput }, ({ ctx, data }) =>
		createMapPin(getDb(), ctx, data),
	),
	update: procedure({ input: updateMapPinInput }, ({ ctx, data }) => {
		updateMapPin(getDb(), ctx, data)
		return ok
	}),
	delete: procedure({ input: mapPinRefInput }, ({ ctx, data }) => {
		deleteMapPin(getDb(), ctx, data)
		return ok
	}),
}
