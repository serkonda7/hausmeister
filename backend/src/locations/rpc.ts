// Procedures for locations (rights: see ./service.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import {
	createLocationInput,
	idSchema,
	moveLocationInput,
	updateLocationInput,
} from 'shared/src/items/inputs'
import { byIdInput, movePhotoInput } from 'shared/src/sites/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { deleteLocationPhoto, moveLocationPhoto, setLocationCoverPhoto } from './photos'
import {
	createLocation,
	deleteLocation,
	getLocation,
	listLocations,
	moveLocation,
	updateLocation,
} from './service'

export const locationsRpc = {
	/** LocationNode[] (tree with visible item counts). */
	list: procedure({}, ({ ctx }) => listLocations(itemsDb(), ctx)),

	/** LocationDetail (path, children, rights). Items: rpc.search.items({ locationId, locationScope: "direct" }). */
	get: procedure({ input: type({ id: idSchema }) }, ({ ctx, data }) =>
		getLocation(itemsDb(), ctx, data.id),
	),

	create: procedure({ input: createLocationInput }, ({ ctx, data }) =>
		createLocation(itemsDb(), ctx, data),
	),

	update: procedure({ input: updateLocationInput }, ({ ctx, data }) => {
		updateLocation(itemsDb(), ctx, data)
		return ok
	}),

	move: procedure({ input: moveLocationInput }, ({ ctx, data }) => {
		moveLocation(itemsDb(), ctx, data)
		return ok
	}),

	/** Returns { movedItems, movedLocations } (admins: contents move up a level). */
	delete: procedure({ input: type({ id: idSchema }) }, ({ ctx, data }) =>
		deleteLocation(itemsDb(), ctx, data),
	),

	// Photo upload is the multipart route POST /api/v1/locations/:locationId/photos (./upload.ts).
	deletePhoto: procedure({ input: byIdInput }, ({ ctx, data }) => {
		deleteLocationPhoto(itemsDb(), ctx, data)
		return ok
	}),

	setCoverPhoto: procedure({ input: byIdInput }, ({ ctx, data }) => {
		setLocationCoverPhoto(itemsDb(), ctx, data)
		return ok
	}),

	movePhoto: procedure({ input: movePhotoInput }, ({ ctx, data }) => {
		moveLocationPhoto(itemsDb(), ctx, data)
		return ok
	}),
}
