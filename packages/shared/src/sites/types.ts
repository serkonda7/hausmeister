// Answers of the site and trip procedures (backend/src/sites).
import type {
	PhotoCompare,
	SiteAccess,
	SiteCategory,
	SiteCondition,
	SiteHeritage,
} from './constants'

export type SiteLevel = 'view' | 'edit' | 'manage'

/** One pin and list row. */
export type SiteListRow = {
	id: string
	name: string
	category: SiteCategory
	lat: number
	lng: number
	condition: SiteCondition | null
	access: SiteAccess | null
	summary: string | null
	coverPhotoId: string | null
	visited: boolean
	/** 0 and null without the map right: visits are the family's diary. */
	visitCount: number
	lastVisitOn: string | null
}

export type SitePhotoRow = {
	id: string
	caption: string | null
	credit: string | null
	dated: string | null
	compare: PhotoCompare | null
	/** Always null without the map right. */
	visitId: string | null
}

export type SiteSourceRow = { id: string; number: number; text: string; url: string | null }

export type SiteVisitRow = {
	id: string
	visitedOn: string
	visitedAt: string | null
	companions: string | null
	notes: string | null
	trip: { id: string; title: string } | null
	/** This visit's photos, in display order. */
	photoIds: string[]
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
	category: SiteCategory
	lat: number
	lng: number
	condition: SiteCondition | null
	access: SiteAccess | null
	accessNote: string | null
	heritage: SiteHeritage | null
	built: string | null
	usedUntil: string | null
	summary: string | null
	article: string
	visibility: 'household' | 'private'
	visited: boolean
	createdAt: Date
	updatedAt: Date
	photos: SitePhotoRow[]
	sources: SiteSourceRow[]
	/** Newest first; empty without the map right. */
	visits: SiteVisitRow[]
	items: SiteItemRow[]
	/** The people it is shared with; null below `manage`. */
	sharedWith: { id: string; displayName: string }[] | null
}

export type SiteRevisionRow = {
	id: string
	version: number
	article: string
	createdAt: Date
	author: string | null
}

export type TripListRow = {
	id: string
	title: string
	startedOn: string
	endedOn: string | null
	distanceKm: number | null
	companions: string | null
	/** Only stops at sites the caller can see are counted. */
	stopCount: number
	coverPhotoId: string | null
}

export type TripStop = {
	visitId: string
	visitedOn: string
	visitedAt: string | null
	notes: string | null
	photoIds: string[]
	site: { id: string; name: string; category: SiteCategory; lat: number; lng: number }
}

export type TripDetail = {
	id: string
	version: number
	title: string
	startedOn: string
	endedOn: string | null
	distanceKm: number | null
	companions: string | null
	notes: string | null
	/** Everyone with the map right `write`. */
	canEdit: boolean
	/** Creator or admin. */
	canDelete: boolean
	/** By date, then time, then creation. */
	stops: TripStop[]
}
