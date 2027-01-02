// Answers of the site procedures (backend/src/sites).
import type {
	PhotoCompare,
	SiteAccess,
	SiteCategory,
	SiteCondition,
	SiteEvent,
	SiteFact,
	SiteHazard,
	SiteHeritage,
	SitePartAccess,
	SiteSecurity,
	SiteUsage,
} from './constants'
import type { SiteShape } from './shape'

export type SiteLevel = 'view' | 'edit' | 'manage'

/** One pin and list row. */
export type SiteListRow = {
	id: string
	name: string
	/** Other names, separated by commas. */
	aliases: string | null
	category: SiteCategory
	lat: number
	lng: number
	condition: SiteCondition | null
	access: SiteAccess | null
	usage: SiteUsage | null
	/** Of the site and all its parts. */
	hazards: SiteHazard[]
	/** Not checked by anyone yet. */
	unconfirmed: boolean
	summary: string | null
	coverPhotoId: string | null
	updatedAt: Date
}

export type SitePhotoRow = {
	id: string
	caption: string | null
	credit: string | null
	dated: string | null
	compare: PhotoCompare | null
	group: string | null
}

/** A source written out, as anyone with a public link sees it. */
export type PublicSourceRow = { id: string; number: number; text: string; url: string | null }

export type SiteSourceRow = PublicSourceRow & {
	/** Null for a source from before the bibliography. */
	entryId: string | null
	pages: string | null
	/** The entry has a scanned copy to read. */
	hasDocument: boolean
	/** The work's copy in the inventory; null also when the caller cannot see it. */
	item: { id: string; name: string } | null
}

/** A part of a site with its own position. */
export type SitePartRow = {
	id: string
	name: string
	note: string | null
	lat: number
	lng: number
	/** A drawn line or area; the position is then where its number stands. */
	shape: SiteShape | null
	/** Null: as the site. */
	access: SitePartAccess | null
	hazards: SiteHazard[]
}

/** A linked inventory item the caller can see; hidden ones are left out without a trace. */
export type SiteItemRow = {
	id: string
	name: string
	typeName: string
	typeIcon: string | null
}

export type SiteDetail = {
	id: string
	version: number
	level: SiteLevel
	name: string
	aliases: string | null
	category: SiteCategory
	lat: number
	lng: number
	condition: SiteCondition | null
	access: SiteAccess | null
	accessNote: string | null
	heritage: SiteHeritage | null
	usage: SiteUsage | null
	/** The site's own, without those of its parts. Empty: unknown. */
	hazards: SiteHazard[]
	hazardNote: string | null
	/** Empty: unknown. Never part of a public link. */
	security: SiteSecurity[]
	/** 'YYYY-MM-DD': when access, usage, hazards and security were last checked. */
	checkedOn: string | null
	built: string | null
	usedUntil: string | null
	/** Building data. */
	facts: SiteFact[]
	/** Usage history. */
	timeline: SiteEvent[]
	summary: string | null
	article: string
	/** Not checked by anyone yet. */
	unconfirmed: boolean
	visibility: 'household' | 'private'
	createdAt: Date
	updatedAt: Date
	photos: SitePhotoRow[]
	/** In the order they were added; shown numbered from 1. */
	parts: SitePartRow[]
	sources: SiteSourceRow[]
	items: SiteItemRow[]
}

export type SiteRevisionRow = {
	id: string
	version: number
	article: string
	createdAt: Date
	author: string | null
}

/** A place of lostplace.club near a site. */
export type NearbyPlace = {
	/** Its number there. */
	id: number
	name: string
	url: string
	lat: number
	lng: number
	meters: number
	/** A visible site that has the place's page among its sources. */
	site: { id: string; name: string } | null
}

export type NearbyResult = {
	/** Within the largest of `NEARBY_RADII`, nearest first. */
	places: NearbyPlace[]
	/** Beyond this there may be more than lostplace.club lists at once; null if nothing is missing. */
	completeMeters: number | null
}
