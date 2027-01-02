// German labels and icon names for the enums of historic sites (shared/src/sites).

import { m } from 'shared/src/paraglide/messages'
import type {
	SiteAccess,
	SiteCategory,
	SiteCheck,
	SiteCondition,
	SiteHazard,
	SiteHeritage,
	SiteSecurity,
	SiteUsage,
} from 'shared/src/sites/constants'
import type { MapMarker, MapPoint } from '~/components/map/types'
import type { IconName } from '~/components/ui/icons'

export const siteCategoryLabel = (c: SiteCategory): string =>
	({
		industry: m.site_category_industry,
		railway: m.site_category_railway,
		mining: m.site_category_mining,
		military: m.site_category_military,
		castle: m.site_category_castle,
		building: m.site_category_building,
		mill: m.site_category_mill,
		religious: m.site_category_religious,
		monument: m.site_category_monument,
		other: m.site_category_other,
	})[c]()

export const SITE_CATEGORY_ICONS: Record<SiteCategory, IconName> = {
	industry: 'building-factory',
	railway: 'train',
	mining: 'pick',
	military: 'shield',
	castle: 'building-castle',
	building: 'building',
	mill: 'windmill',
	religious: 'building-church',
	monument: 'building-monument',
	other: 'map-pin',
}

export const siteConditionLabel = (c: SiteCondition): string =>
	({
		intact: m.site_condition_intact,
		altered: m.site_condition_altered,
		decayed: m.site_condition_decayed,
		ruin: m.site_condition_ruin,
		remains: m.site_condition_remains,
		gone: m.site_condition_gone,
	})[c]()

export const siteAccessLabel = (a: SiteAccess): string =>
	({
		free: m.site_access_free,
		grounds: m.site_access_grounds,
		permission: m.site_access_permission,
		guided: m.site_access_guided,
		closed: m.site_access_closed,
	})[a]()

export const siteUsageLabel = (u: SiteUsage): string =>
	({
		in_use: m.site_usage_in_use,
		partly_used: m.site_usage_partly_used,
		vacant: m.site_usage_vacant,
	})[u]()

export const siteHazardLabel = (h: SiteHazard): string =>
	({
		collapse: m.site_hazard_collapse,
		fire_damage: m.site_hazard_fire_damage,
		fall: m.site_hazard_fall,
		pollutants: m.site_hazard_pollutants,
		munitions: m.site_hazard_munitions,
	})[h]()

export const siteSecurityLabel = (s: SiteSecurity): string =>
	({
		cameras: m.site_security_cameras,
		guards: m.site_security_guards,
		alarm: m.site_security_alarm,
		none: m.site_security_none,
	})[s]()

export const siteCheckLabel = (c: SiteCheck): string =>
	c === 'confirmed' ? m.site_confirmed() : m.site_unconfirmed()

export const siteHeritageLabel = (h: SiteHeritage): string =>
	({ building: m.site_heritage_building, ground: m.site_heritage_ground })[h]()

/** "Industrie · Ruine · Leerstehend · Baudenkmal" */
export const siteSubtitle = (site: {
	category: SiteCategory
	condition: SiteCondition | null
	usage?: SiteUsage | null
	heritage: SiteHeritage | null
}): string =>
	[
		siteCategoryLabel(site.category),
		site.condition && siteConditionLabel(site.condition),
		site.usage && siteUsageLabel(site.usage),
		site.heritage && siteHeritageLabel(site.heritage),
	]
		.filter(Boolean)
		.join(' · ')

/** A site's pin on a map. */
export const siteMarker = (
	id: string,
	label: string,
	site: MapPoint & {
		category: SiteCategory
		condition?: SiteCondition | null
		unconfirmed?: boolean
	},
): MapMarker => ({
	id,
	lat: site.lat,
	lng: site.lng,
	label,
	gone: site.condition === 'gone',
	unconfirmed: site.unconfirmed,
	icon: SITE_CATEGORY_ICONS[site.category],
})

export const siteVisibilityLabel = (v: 'household' | 'private'): string =>
	v === 'household' ? m.site_visibility_household() : m.site_visibility_private()

/** Suggestions for the labels of the building data. */
export const siteDataLabels = (): string[] => [
	m.sitedata_usable_area(),
	m.sitedata_dimensions(),
	m.sitedata_construction(),
	m.sitedata_wall_thickness(),
	m.sitedata_storeys(),
	m.sitedata_client(),
	m.sitedata_architect(),
	m.sitedata_costs(),
]
