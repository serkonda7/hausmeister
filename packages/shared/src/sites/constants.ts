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

/** `grounds`: the grounds are accessible, the building is locked. */
export const SITE_ACCESS = ['free', 'grounds', 'permission', 'guided', 'closed'] as const
export type SiteAccess = (typeof SITE_ACCESS)[number]

/** Of a part; without one it is accessible as its site. */
export const SITE_PART_ACCESS = ['free', 'permission', 'guided', 'closed'] as const
export type SitePartAccess = (typeof SITE_PART_ACCESS)[number]

export const SITE_USAGE = ['in_use', 'partly_used', 'vacant'] as const
export type SiteUsage = (typeof SITE_USAGE)[number]

// Of the next two lists, empty means unknown, never "safe" or "not watched".
export const SITE_HAZARDS = ['collapse', 'fire_damage', 'fall', 'pollutants', 'munitions'] as const
export type SiteHazard = (typeof SITE_HAZARDS)[number]

/** `none`: checked and nothing found; never combined with the others. */
export const SITE_SECURITY = ['cameras', 'guards', 'alarm', 'none'] as const
export type SiteSecurity = (typeof SITE_SECURITY)[number]

/** Listed monument: Baudenkmal or Bodendenkmal. */
export const SITE_HERITAGE = ['building', 'ground'] as const
export type SiteHeritage = (typeof SITE_HERITAGE)[number]

/** Whether someone has checked the entry; the map's filter. */
export const SITE_CHECKS = ['confirmed', 'unconfirmed'] as const
export type SiteCheck = (typeof SITE_CHECKS)[number]

export const PHOTO_COMPARE = ['then', 'now'] as const
export type PhotoCompare = (typeof PHOTO_COMPARE)[number]

export const PHOTO_GROUP_MAX = 60

export const SITE_NAME_MAX = 200
export const SITE_SUMMARY_MAX = 300
export const SITE_HAZARD_NOTE_MAX = 300
export const SITE_ALIASES_MAX = 300
export const SITE_ARTICLE_MAX = 50_000
/** Building data of a site: rows, and the length of their two parts. */
export const SITE_FACTS_MAX = 30
export const SITE_FACT_LABEL_MAX = 60
export const SITE_FACT_VALUE_MAX = 300
/** One free row of building data, e.g. { label: 'Nutzfläche', value: '750 m²' }. */
export type SiteFact = { label: string; value: string }
/** Usage history of a site: rows, and the length of their two parts. */
export const SITE_TIMELINE_MAX = 100
export const SITE_EVENT_DATE_MAX = 60
export const SITE_EVENT_TEXT_MAX = 1000
/**
 * One event of the usage history. The date is free text ("um 1850"); the text
 * takes the article's inline Markdown, `[^3]` cites the source with number 3.
 */
export type SiteEvent = { date: string; text: string }
/** Parts of a site with their own position, e.g. an entrance or a shaft. */
export const SITE_PARTS_MAX = 50
export const SITE_PART_NAME_MAX = 100
export const SITE_PART_NOTE_MAX = 300
/** Entries of one import. */
export const SITE_IMPORT_MAX = 200
/** Of a map file to import, and of the KML unpacked from it. */
export const MAP_FILE_MAX_BYTES = 20 * 1024 * 1024
export const MAP_LINK_MAX = 2000
/** Kilometres around a site to show places of lostplace.club; the server sends those within the largest. */
export const NEARBY_RADII = [3, 5, 10, 25] as const
export type NearbyRadius = (typeof NEARBY_RADII)[number]

/** Image URL of a site photo (or its WebP thumbnail). */
export const sitePhotoUrl = (photoId: string, size?: 'thumb') =>
	`/files/sites/${encodeURIComponent(photoId)}${size ? `?size=${size}` : ''}`

/** POST multipart: `file`. */
export const sitePhotoUploadUrl = (siteId: string) =>
	`/api/v1/sites/${encodeURIComponent(siteId)}/photos`
