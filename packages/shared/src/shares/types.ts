// Answers of the public link procedures (backend/src/shares).
import type { PublicSourceRow, SiteDetail, SitePartRow, SitePhotoRow } from '../sites/types'

export type ShareTarget = { kind: 'item' | 'site'; id: string }

/** A link as its managers see it. The URL is only known when it is created. */
export type ShareLinkRow = {
	id: string
	createdAt: Date
	expiresAt: Date
	createdByName: string
	hasPassword: boolean
	showDetails: boolean
	/** False while the creator is disabled or may no longer share the target: the link then opens nothing. */
	active: boolean
}

/** One attribute, already formatted: ids and definitions stay on the server. */
export type SharedField = { label: string; text: string; href: string | null }

/** What anyone with the link sees of an item. Never price, receipts, files, owner, place or people. */
export type SharedItem = {
	kind: 'item'
	name: string
	typeName: string
	description: string | null
	/** Null unless the link shows details. */
	details: { condition: string | null; fields: SharedField[] } | null
	photoIds: string[]
}

/** What anyone with the link sees of a site. Never linked items, people or `security`. */
export type SharedSite = { kind: 'site' } & Pick<
	SiteDetail,
	| 'name'
	| 'aliases'
	| 'category'
	| 'lat'
	| 'lng'
	| 'condition'
	| 'access'
	| 'accessNote'
	| 'heritage'
	| 'usage'
	| 'hazards'
	| 'hazardNote'
	| 'checkedOn'
	| 'built'
	| 'usedUntil'
	| 'facts'
	| 'timeline'
	| 'summary'
	| 'article'
	| 'unconfirmed'
> & { photos: SitePhotoRow[]; parts: SitePartRow[]; sources: PublicSourceRow[] }

export type SharedContent = (SharedItem | SharedSite) & { expiresAt: Date }

/** `locked`: needs the password first; says nothing about the target. */
export type SharedPage = { state: 'locked' } | { state: 'open'; content: SharedContent }
