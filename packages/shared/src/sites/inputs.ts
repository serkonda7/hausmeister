// Input schemas of the site procedures.
import '../arktype.config'
import { type } from 'arktype'
import { createEntryInput, entryTitle, webUrl } from '../bibliography/inputs'
import { isValidIsoDate } from '../iso-date'
import { idSchema } from '../items/inputs'
import {
	MAP_LINK_MAX,
	PHOTO_COMPARE,
	PHOTO_GROUP_MAX,
	SITE_ACCESS,
	SITE_ALIASES_MAX,
	SITE_ARTICLE_MAX,
	SITE_CATEGORIES,
	SITE_CONDITIONS,
	SITE_EVENT_DATE_MAX,
	SITE_EVENT_TEXT_MAX,
	SITE_FACT_LABEL_MAX,
	SITE_FACT_VALUE_MAX,
	SITE_FACTS_MAX,
	SITE_HAZARD_NOTE_MAX,
	SITE_HAZARDS,
	SITE_HERITAGE,
	SITE_IMPORT_MAX,
	SITE_NAME_MAX,
	SITE_PART_ACCESS,
	SITE_PART_NAME_MAX,
	SITE_PART_NOTE_MAX,
	SITE_PARTS_MAX,
	SITE_SECURITY,
	SITE_SUMMARY_MAX,
	SITE_TIMELINE_MAX,
	SITE_USAGE,
} from './constants'
import { SITE_SHAPE_POINTS_MAX, SITE_SHAPE_POINTS_MIN } from './shape'

const version = type('number.safe & number.integer >= 1')
const nullIfEmpty = type('string').pipe((v) => (v === '' ? null : v))
export const isoDate = type('string').narrow(
	(s, ctx) => isValidIsoDate(s) || ctx.reject({ message: 'invalid date' }),
)
const visibility = type("'household' | 'private'")

const fact = type({
	'+': 'delete',
	label: type('string.trim').to(`1 <= string <= ${SITE_FACT_LABEL_MAX}`),
	value: type('string.trim').to(`1 <= string <= ${SITE_FACT_VALUE_MAX}`),
})

const event = type({
	'+': 'delete',
	date: type('string.trim').to(`1 <= string <= ${SITE_EVENT_DATE_MAX}`),
	text: type('string.trim').to(`1 <= string <= ${SITE_EVENT_TEXT_MAX}`),
})

/** Duplicates are dropped, the rest is kept in the order of the constants. */
const hazards = type
	.enumerated(...SITE_HAZARDS)
	.array()
	.pipe((v) => SITE_HAZARDS.filter((h) => v.includes(h)))
const security = type
	.enumerated(...SITE_SECURITY)
	.array()
	.narrow(
		(v, ctx) =>
			!v.includes('none') ||
			v.every((s) => s === 'none') ||
			ctx.reject({ message: '"none" cannot be combined with others' }),
	)
	.pipe((v) => SITE_SECURITY.filter((s) => v.includes(s)))

const siteFields = {
	name: type('string.trim').to(`1 <= string <= ${SITE_NAME_MAX}`),
	aliases: type('string.trim').to(`string <= ${SITE_ALIASES_MAX}`).pipe(nullIfEmpty).or('null'),
	category: type.enumerated(...SITE_CATEGORIES),
	lat: type('-90 <= number <= 90'),
	lng: type('-180 <= number <= 180'),
	condition: type.enumerated(...SITE_CONDITIONS).or('null'),
	access: type.enumerated(...SITE_ACCESS).or('null'),
	accessNote: type('string.trim').to('string <= 300').pipe(nullIfEmpty).or('null'),
	heritage: type.enumerated(...SITE_HERITAGE).or('null'),
	usage: type.enumerated(...SITE_USAGE).or('null'),
	/** The whole list. */
	hazards,
	hazardNote: type('string.trim')
		.to(`string <= ${SITE_HAZARD_NOTE_MAX}`)
		.pipe(nullIfEmpty)
		.or('null'),
	/** The whole list. */
	security,
	/** When access, usage, hazards and security were last checked. */
	checkedOn: isoDate.or('null'),
	built: type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	usedUntil: type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	summary: type('string.trim').to(`string <= ${SITE_SUMMARY_MAX}`).pipe(nullIfEmpty).or('null'),
	/** The whole list, in the order shown. */
	facts: fact.array().atMostLength(SITE_FACTS_MAX),
	/** The whole list, in the order shown. */
	timeline: event.array().atMostLength(SITE_TIMELINE_MAX),
	article: type(`string <= ${SITE_ARTICLE_MAX}`),
}

/** Also in a patch of a site. */
const optionalFields = {
	'aliases?': siteFields.aliases,
	'condition?': siteFields.condition,
	'access?': siteFields.access,
	'accessNote?': siteFields.accessNote,
	'heritage?': siteFields.heritage,
	'usage?': siteFields.usage,
	'hazards?': siteFields.hazards,
	'hazardNote?': siteFields.hazardNote,
	'security?': siteFields.security,
	'checkedOn?': siteFields.checkedOn,
	'built?': siteFields.built,
	'usedUntil?': siteFields.usedUntil,
	'facts?': siteFields.facts,
	'timeline?': siteFields.timeline,
	'summary?': siteFields.summary,
	'article?': siteFields.article,
} as const

const newSiteFields = {
	name: siteFields.name,
	category: siteFields.category,
	lat: siteFields.lat,
	lng: siteFields.lng,
	...optionalFields,
} as const

const patchFields = {
	'name?': siteFields.name,
	'category?': siteFields.category,
	'lat?': siteFields.lat,
	'lng?': siteFields.lng,
	...optionalFields,
} as const

export const createSiteInput = type({
	...newSiteFields,
	/** Default: household. */
	'visibility?': visibility,
	/** Default: false. */
	'unconfirmed?': 'boolean',
})
export type CreateSiteInput = typeof createSiteInput.inferIn

/** A patch: only the fields present are changed. Needs `edit`, and `manage` for `visibility`. */
export const updateSiteInput = type({
	id: idSchema,
	version,
	...patchFields,
	'unconfirmed?': 'boolean',
	'visibility?': visibility,
})
export type UpdateSiteInput = typeof updateSiteInput.inferIn

export const siteIdInput = type({ siteId: idSchema })
export const nearbyInput = type({ siteId: idSchema })
export type NearbyInput = typeof nearbyInput.infer
export const mapLinkInput = type({ link: type('string.trim').to(`1 <= string <= ${MAP_LINK_MAX}`) })
export type MapLinkInput = typeof mapLinkInput.infer
export const siteRefInput = type({ id: idSchema, version })
export const searchSitesInput = type({ q: type('string.trim').to('1 <= string <= 100') })

export const restoreRevisionInput = type({ id: idSchema, version, revisionId: idSchema })

/** What a source cites: an `entryId` of the bibliography or a new `entry`, exactly one of them. */
const citation = {
	'entryId?': idSchema,
	'entry?': createEntryInput,
	/** Where in the work, e.g. "S. 12–14". */
	'pages?': type('string.trim').to('string <= 100').pipe(nullIfEmpty).or('null'),
} as const
export const addSourceInput = type({ siteId: idSchema, ...citation })
export type AddSourceInput = typeof addSourceInput.inferIn
export const updateSourceInput = type({ id: idSchema, ...citation })
export type UpdateSourceInput = typeof updateSourceInput.inferIn

const partFields = {
	name: type('string.trim').to(`1 <= string <= ${SITE_PART_NAME_MAX}`),
	'note?': type('string.trim').to(`string <= ${SITE_PART_NOTE_MAX}`).pipe(nullIfEmpty).or('null'),
	lat: siteFields.lat,
	lng: siteFields.lng,
	/** Null: as the site. */
	'access?': type.enumerated(...SITE_PART_ACCESS).or('null'),
	'hazards?': hazards,
}
const shapePoint = type({ '+': 'delete', lat: siteFields.lat, lng: siteFields.lng })
const line = type({
	'+': 'delete',
	kind: "'line'",
	points: shapePoint
		.array()
		.atLeastLength(SITE_SHAPE_POINTS_MIN.line)
		.atMostLength(SITE_SHAPE_POINTS_MAX),
})
const area = type({
	'+': 'delete',
	kind: "'area'",
	points: shapePoint
		.array()
		.atLeastLength(SITE_SHAPE_POINTS_MIN.area)
		.atMostLength(SITE_SHAPE_POINTS_MAX),
})
/** `lat` and `lng` are then its `shapeAnchor`; null makes the part a single point. */
const shape = line.or(area).or('null')
export const addPartInput = type({ siteId: idSchema, ...partFields, 'shape?': shape })
export type AddPartInput = typeof addPartInput.inferIn
export const updatePartInput = type({ id: idSchema, ...partFields, 'shape?': shape })
export type UpdatePartInput = typeof updatePartInput.inferIn

/** One entry of an import; `[^1]` in the article cites the first of `sources`. */
export const importSiteEntry = type({
	...newSiteFields,
	'sources?': type({ text: entryTitle, 'url?': webUrl }).array().atMostLength(100),
	'parts?': type(partFields).array().atMostLength(SITE_PARTS_MAX),
})
export type ImportSiteEntry = typeof importSiteEntry.infer
export const importSitesInput = type({
	sites: importSiteEntry.array().atMostLength(SITE_IMPORT_MAX),
	/** Existing sites that get a source instead. One of the two lists must have something in it. */
	'updates?': type({ siteId: idSchema, source: { text: entryTitle, url: webUrl } })
		.array()
		.atMostLength(SITE_IMPORT_MAX),
	/** Of all new entries. Default: household. */
	'visibility?': visibility,
	/** Of all new entries. Default: false. */
	'unconfirmed?': 'boolean',
})
export type ImportSitesInput = typeof importSitesInput.inferIn

/**
 * What a research found out about an existing site: changed fields, and new sources and parts.
 * A source's `number` is the one the texts cite it with; the site may give it another one.
 */
const siteUpdateFields = {
	...patchFields,
	'sources?': type({
		number: type('1 <= number.integer <= 999999'),
		text: entryTitle,
		'url?': webUrl,
	})
		.array()
		.atMostLength(100),
	'parts?': type(partFields).array().atMostLength(SITE_PARTS_MAX),
} as const
export const siteUpdate = type(siteUpdateFields)
export type SiteUpdate = typeof siteUpdate.infer
export const extendSiteInput = type({ id: idSchema, version, ...siteUpdateFields })
export type ExtendSiteInput = typeof extendSiteInput.inferIn

/** The heading a photo appears under; empty means none. */
export const photoGroup = type('string.trim').to(`string <= ${PHOTO_GROUP_MAX}`).pipe(nullIfEmpty)

export const updatePhotoInput = type({
	id: idSchema,
	'caption?': type('string.trim').to('string <= 300').pipe(nullIfEmpty).or('null'),
	'credit?': type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
	'dated?': type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	'group?': photoGroup.or('null'),
	/** Takes the role from the photo that has it now. */
	'compare?': type.enumerated(...PHOTO_COMPARE).or('null'),
})
export type UpdatePhotoInput = typeof updatePhotoInput.inferIn

/** Swaps a photo with its neighbour in the same group. */
export const movePhotoInput = type({ id: idSchema, direction: "'back' | 'forward'" })
export type MovePhotoInput = typeof movePhotoInput.infer

export const siteItemInput = type({ siteId: idSchema, itemId: idSchema })
export const byIdInput = type({ id: idSchema })
