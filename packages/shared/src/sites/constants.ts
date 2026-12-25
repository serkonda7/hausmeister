// Enum values and limits of historic sites, shared by client and server.
// Kept in sync with backend/src/db/schema.ts by hand. No ArkType here: route
// search params import this file.

export const SITE_CATEGORIES = [
	'industry',
	'railway',
	'mining',
	'military',
	'castle',
	'building',
	'mill',
	'religious',
	'monument',
	'other',
] as const
export type SiteCategory = (typeof SITE_CATEGORIES)[number]

export const SITE_CONDITIONS = ['intact', 'altered', 'decayed', 'ruin', 'remains', 'gone'] as const
export type SiteCondition = (typeof SITE_CONDITIONS)[number]

export const SITE_ACCESS = ['free', 'permission', 'guided', 'closed'] as const
export type SiteAccess = (typeof SITE_ACCESS)[number]

/** Listed monument: Baudenkmal or Bodendenkmal. */
export const SITE_HERITAGE = ['building', 'ground'] as const
export type SiteHeritage = (typeof SITE_HERITAGE)[number]

export const PHOTO_COMPARE = ['then', 'now'] as const
export type PhotoCompare = (typeof PHOTO_COMPARE)[number]

export const SITE_NAME_MAX = 200
export const SITE_SUMMARY_MAX = 300
export const SITE_ARTICLE_MAX = 50_000
/** Entries of one import. */
export const SITE_IMPORT_MAX = 200

/** What a pin shows. A site without a visit is one still to see. */
export type SiteStatus = 'visited' | 'planned' | 'gone'
export const siteStatus = (s: { condition: SiteCondition | null; visited: boolean }): SiteStatus =>
	s.condition === 'gone' ? 'gone' : s.visited ? 'visited' : 'planned'

/** Image URL of a site photo (or its WebP thumbnail). */
export const sitePhotoUrl = (photoId: string, size?: 'thumb') =>
	`/files/sites/${encodeURIComponent(photoId)}${size ? `?size=${size}` : ''}`

/** POST multipart: `file`, optional `visitId`. */
export const sitePhotoUploadUrl = (siteId: string) =>
	`/api/v1/sites/${encodeURIComponent(siteId)}/photos`
