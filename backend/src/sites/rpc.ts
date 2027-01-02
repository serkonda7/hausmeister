// Procedures for sites. Logic and permission checks live in the
// services; these add auth and input validation. The photo upload is the
// multipart route POST /api/v1/sites/:siteId/photos (./upload.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import {
	addPartInput,
	addSourceInput,
	byIdInput,
	createSiteInput,
	extendSiteInput,
	importSitesInput,
	mapLinkInput,
	movePhotoInput,
	nearbyInput,
	restoreRevisionInput,
	searchSitesInput,
	siteIdInput,
	siteItemInput,
	siteRefInput,
	updatePartInput,
	updatePhotoInput,
	updateSiteInput,
	updateSourceInput,
} from 'shared/src/sites/inputs'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { readMapLink } from './map-link'
import { searchNearby } from './nearby'
import { addPart, deletePart, updatePart } from './parts'
import { deletePhoto, movePhoto, setCoverPhoto, updatePhoto } from './photos'
import {
	createSite,
	deleteSite,
	extendSite,
	getSite,
	importSites,
	linkItem,
	listRevisions,
	listSites,
	restoreRevision,
	searchSites,
	sitesForItem,
	unlinkItem,
	updateSite,
} from './service'
import { addSource, deleteSource, updateSource } from './sources'

export const sitesRpc = {
	list: procedure({}, ({ ctx }) => listSites(getDb(), ctx)),
	search: procedure({ input: searchSitesInput }, ({ ctx, data }) =>
		searchSites(getDb(), ctx, data),
	),
	get: procedure({ input: siteIdInput }, ({ ctx, data }) => getSite(getDb(), ctx, data)),
	create: procedure({ input: createSiteInput }, ({ ctx, data }) =>
		createSite(getDb(), ctx, data),
	),
	import: procedure({ input: importSitesInput }, ({ ctx, data }) =>
		importSites(getDb(), ctx, data),
	),
	/** The KML of a Google My Maps map; asks Google. */
	mapLink: procedure({ input: mapLinkInput }, ({ ctx, data }) => readMapLink(ctx, data)),
	/** Places of lostplace.club; asks their server. */
	nearby: procedure({ input: nearbyInput }, ({ ctx, data }) => searchNearby(getDb(), ctx, data)),
	update: procedure({ input: updateSiteInput }, ({ ctx, data }) =>
		updateSite(getDb(), ctx, data),
	),
	/** The result of a research, in one step with its sources and parts. */
	extend: procedure({ input: extendSiteInput }, ({ ctx, data }) =>
		extendSite(getDb(), ctx, data),
	),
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

	addPart: procedure({ input: addPartInput }, ({ ctx, data }) => addPart(getDb(), ctx, data)),
	updatePart: procedure({ input: updatePartInput }, ({ ctx, data }) => {
		updatePart(getDb(), ctx, data)
		return ok
	}),
	deletePart: procedure({ input: byIdInput }, ({ ctx, data }) => {
		deletePart(getDb(), ctx, data)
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

	movePhoto: procedure({ input: movePhotoInput }, ({ ctx, data }) => {
		movePhoto(getDb(), ctx, data)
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
