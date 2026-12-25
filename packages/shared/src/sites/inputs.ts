// Input schemas of the site and trip procedures.
import '../arktype.config'
import { type } from 'arktype'
import { isValidIsoDate } from '../iso-date'
import { idSchema } from '../items/inputs'
import {
	PHOTO_COMPARE,
	SITE_ACCESS,
	SITE_ARTICLE_MAX,
	SITE_CATEGORIES,
	SITE_CONDITIONS,
	SITE_HERITAGE,
	SITE_IMPORT_MAX,
	SITE_NAME_MAX,
	SITE_SUMMARY_MAX,
} from './constants'

const version = type('number.safe & number.integer >= 1')
const nullIfEmpty = type('string').pipe((v) => (v === '' ? null : v))
export const isoDate = type('string').narrow(
	(s, ctx) => isValidIsoDate(s) || ctx.reject({ message: 'invalid date' }),
)
const time = type(/^([01]\d|2[0-3]):[0-5]\d$/)
const visibility = type("'household' | 'private'")

/** Only http(s): the UI renders it as a link. */
const webUrl = type('string.trim')
	.to('string <= 1000')
	.narrow(
		(s, ctx) =>
			s === '' ||
			(/^https?:\/\//i.test(s) && URL.canParse(s)) ||
			ctx.reject({ message: 'invalid url' }),
	)
	.pipe(nullIfEmpty)
	.or('null')

const siteFields = {
	name: type('string.trim').to(`1 <= string <= ${SITE_NAME_MAX}`),
	category: type.enumerated(...SITE_CATEGORIES),
	lat: type('-90 <= number <= 90'),
	lng: type('-180 <= number <= 180'),
	condition: type.enumerated(...SITE_CONDITIONS).or('null'),
	access: type.enumerated(...SITE_ACCESS).or('null'),
	accessNote: type('string.trim').to('string <= 300').pipe(nullIfEmpty).or('null'),
	heritage: type.enumerated(...SITE_HERITAGE).or('null'),
	built: type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	usedUntil: type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	summary: type('string.trim').to(`string <= ${SITE_SUMMARY_MAX}`).pipe(nullIfEmpty).or('null'),
	article: type(`string <= ${SITE_ARTICLE_MAX}`),
}

const newSiteFields = {
	name: siteFields.name,
	category: siteFields.category,
	lat: siteFields.lat,
	lng: siteFields.lng,
	'condition?': siteFields.condition,
	'access?': siteFields.access,
	'accessNote?': siteFields.accessNote,
	'heritage?': siteFields.heritage,
	'built?': siteFields.built,
	'usedUntil?': siteFields.usedUntil,
	'summary?': siteFields.summary,
	'article?': siteFields.article,
} as const

export const createSiteInput = type({
	...newSiteFields,
	/** Default: household. */
	'visibility?': visibility,
})
export type CreateSiteInput = typeof createSiteInput.inferIn

/** A patch: only the fields present are changed. Needs `edit`. */
export const updateSiteInput = type({
	id: idSchema,
	version,
	'name?': siteFields.name,
	'category?': siteFields.category,
	'lat?': siteFields.lat,
	'lng?': siteFields.lng,
	'condition?': siteFields.condition,
	'access?': siteFields.access,
	'accessNote?': siteFields.accessNote,
	'heritage?': siteFields.heritage,
	'built?': siteFields.built,
	'usedUntil?': siteFields.usedUntil,
	'summary?': siteFields.summary,
	'article?': siteFields.article,
})
export type UpdateSiteInput = typeof updateSiteInput.inferIn

export const siteIdInput = type({ siteId: idSchema })
export const siteRefInput = type({ id: idSchema, version })

/** Needs `manage`. `principalIds` replaces the whole list of readers. */
export const shareSiteInput = type({
	id: idSchema,
	version,
	visibility,
	principalIds: idSchema.array().atMostLength(100),
})
export type ShareSiteInput = typeof shareSiteInput.infer

export const restoreRevisionInput = type({ id: idSchema, version, revisionId: idSchema })

const sourceText = type('string.trim').to('1 <= string <= 500')
export const addSourceInput = type({ siteId: idSchema, text: sourceText, 'url?': webUrl })
export type AddSourceInput = typeof addSourceInput.inferIn
export const updateSourceInput = type({ id: idSchema, text: sourceText, 'url?': webUrl })
export type UpdateSourceInput = typeof updateSourceInput.inferIn

/** One entry of an import; `[^1]` in the article cites the first of `sources`. */
export const importSiteEntry = type({
	...newSiteFields,
	'sources?': type({ text: sourceText, 'url?': webUrl }).array().atMostLength(100),
})
export type ImportSiteEntry = typeof importSiteEntry.infer
export const importSitesInput = type({
	sites: importSiteEntry.array().atLeastLength(1).atMostLength(SITE_IMPORT_MAX),
	/** Of all entries. Default: household. */
	'visibility?': visibility,
})
export type ImportSitesInput = typeof importSitesInput.inferIn

const visitFields = {
	visitedOn: isoDate,
	'visitedAt?': time.or('null'),
	'companions?': type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
	'notes?': type('string.trim').to('string <= 5000').pipe(nullIfEmpty).or('null'),
	'tripId?': idSchema.or('null'),
} as const
export const createVisitInput = type({ siteId: idSchema, ...visitFields })
export type CreateVisitInput = typeof createVisitInput.inferIn
/** Replaces the visit's fields; optional ones left out become null. */
export const updateVisitInput = type({ id: idSchema, ...visitFields })
export type UpdateVisitInput = typeof updateVisitInput.inferIn

export const updatePhotoInput = type({
	id: idSchema,
	'caption?': type('string.trim').to('string <= 300').pipe(nullIfEmpty).or('null'),
	'credit?': type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
	'dated?': type('string.trim').to('string <= 60').pipe(nullIfEmpty).or('null'),
	/** Takes the role from the photo that has it now. */
	'compare?': type.enumerated(...PHOTO_COMPARE).or('null'),
	'visitId?': idSchema.or('null'),
})
export type UpdatePhotoInput = typeof updatePhotoInput.inferIn

export const siteItemInput = type({ siteId: idSchema, itemId: idSchema })
export const byIdInput = type({ id: idSchema })

const tripFields = {
	title: type('string.trim').to('1 <= string <= 200'),
	startedOn: isoDate,
	'endedOn?': isoDate.or('null'),
	'distanceKm?': type('0 <= number <= 100000 | null'),
	'companions?': type('string.trim').to('string <= 200').pipe(nullIfEmpty).or('null'),
	'notes?': type('string.trim').to('string <= 5000').pipe(nullIfEmpty).or('null'),
} as const
export const createTripInput = type(tripFields)
export type CreateTripInput = typeof createTripInput.inferIn
/** Replaces the trip's fields; optional ones left out become null. */
export const updateTripInput = type({ id: idSchema, version, ...tripFields })
export type UpdateTripInput = typeof updateTripInput.inferIn
