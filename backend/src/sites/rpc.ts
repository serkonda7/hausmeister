// Procedures for sites and trips. Logic and permission checks live in the
// services; these add auth and input validation. The photo upload is the
// multipart route POST /api/v1/sites/:siteId/photos (./upload.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import {
	addSourceInput,
	byIdInput,
	createSiteInput,
	createTripInput,
	createVisitInput,
	importSitesInput,
	restoreRevisionInput,
	shareSiteInput,
	siteIdInput,
	siteItemInput,
	siteRefInput,
	updatePhotoInput,
	updateSiteInput,
	updateSourceInput,
	updateTripInput,
	updateVisitInput,
} from 'shared/src/sites/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { deletePhoto, setCoverPhoto, updatePhoto } from './photos'
import {
	addSource,
	createSite,
	deleteSite,
	deleteSource,
	getSite,
	importSites,
	linkItem,
	listRevisions,
	listSites,
	restoreRevision,
	shareSite,
	sitesForItem,
	unlinkItem,
	updateSite,
	updateSource,
} from './service'
import { createTrip, deleteTrip, getTrip, listTrips, updateTrip } from './trips'
import { createVisit, deleteVisit, updateVisit } from './visits'

export const sitesRpc = {
	list: procedure({}, ({ ctx }) => listSites(getDb(), ctx)),
	get: procedure({ input: siteIdInput }, ({ ctx, data }) => getSite(getDb(), ctx, data)),
	create: procedure({ input: createSiteInput }, ({ ctx, data }) =>
		createSite(getDb(), ctx, data),
	),
	import: procedure({ input: importSitesInput }, ({ ctx, data }) =>
		importSites(getDb(), ctx, data),
	),
	update: procedure({ input: updateSiteInput }, ({ ctx, data }) =>
		updateSite(getDb(), ctx, data),
	),
	share: procedure({ input: shareSiteInput }, ({ ctx, data }) => shareSite(getDb(), ctx, data)),
	delete: procedure({ input: siteRefInput }, ({ ctx, data }) => {
		deleteSite(getDb(), ctx, data)
		return ok
	}),

	revisions: procedure({ input: siteIdInput }, ({ ctx, data }) =>
		listRevisions(getDb(), ctx, data),
	),
	restoreRevision: procedure({ input: restoreRevisionInput }, ({ ctx, data }) =>
		restoreRevision(getDb(), ctx, data),
	),

	addSource: procedure({ input: addSourceInput }, ({ ctx, data }) =>
		addSource(getDb(), ctx, data),
	),
	updateSource: procedure({ input: updateSourceInput }, ({ ctx, data }) => {
		updateSource(getDb(), ctx, data)
		return ok
	}),
	deleteSource: procedure({ input: byIdInput }, ({ ctx, data }) => {
		deleteSource(getDb(), ctx, data)
		return ok
	}),

	createVisit: procedure({ input: createVisitInput }, ({ ctx, data }) =>
		createVisit(getDb(), ctx, data),
	),
	updateVisit: procedure({ input: updateVisitInput }, ({ ctx, data }) => {
		updateVisit(getDb(), ctx, data)
		return ok
	}),
	deleteVisit: procedure({ input: byIdInput }, ({ ctx, data }) => {
		deleteVisit(getDb(), ctx, data)
		return ok
	}),

	updatePhoto: procedure({ input: updatePhotoInput }, ({ ctx, data }) =>
		updatePhoto(getDb(), ctx, data),
	),
	deletePhoto: procedure({ input: byIdInput }, ({ ctx, data }) => {
		deletePhoto(getDb(), ctx, data)
		return ok
	}),
	setCoverPhoto: procedure({ input: byIdInput }, ({ ctx, data }) => {
		setCoverPhoto(getDb(), ctx, data)
		return ok
	}),

	linkItem: procedure({ input: siteItemInput }, ({ ctx, data }) => {
		linkItem(getDb(), ctx, data)
		return ok
	}),
	unlinkItem: procedure({ input: siteItemInput }, ({ ctx, data }) => {
		unlinkItem(getDb(), ctx, data)
		return ok
	}),
	forItem: procedure({ input: type({ itemId: idSchema }) }, ({ ctx, data }) =>
		sitesForItem(getDb(), ctx, data.itemId),
	),
}

export const tripsRpc = {
	list: procedure({}, ({ ctx }) => listTrips(getDb(), ctx)),
	get: procedure({ input: byIdInput }, ({ ctx, data }) => getTrip(getDb(), ctx, data)),
	create: procedure({ input: createTripInput }, ({ ctx, data }) =>
		createTrip(getDb(), ctx, data),
	),
	update: procedure({ input: updateTripInput }, ({ ctx, data }) =>
		updateTrip(getDb(), ctx, data),
	),
	delete: procedure({ input: siteRefInput }, ({ ctx, data }) => {
		deleteTrip(getDb(), ctx, data)
		return ok
	}),
}
