// The one-line descriptions of a site on the map page.
import type { MapPinRow } from 'shared/src/map-pins/types'
import { m } from 'shared/src/paraglide/messages'
import type { SiteListRow } from 'shared/src/sites/types'
import {
	siteAccessLabel,
	siteCategoryLabel,
	siteConditionLabel,
	siteHazardLabel,
	siteUsageLabel,
} from '~/lib/sites/labels'

const km = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false })

export function distanceText(meters: number) {
	if (meters < 995) return m.mappage_distance_m({ value: Math.round(meters / 10) * 10 })
	return m.mappage_distance_km({
		value: km.format(meters < 9950 ? meters / 1000 : Math.round(meters / 1000)),
	})
}

/** A row of the map page. */
export type MapEntry = SiteListRow | MapPinRow
export const isPin = (entry: MapEntry): entry is MapPinRow => !('category' in entry)

/** "Mühle", or "Pin" */
export const entryKind = (entry: MapEntry) =>
	isPin(entry) ? m.mappin_kind() : siteCategoryLabel(entry.category)

/** What the search box looks in for a pin. */
export const pinSearchText = (pin: MapPinRow) => `${pin.name} ${pin.location?.name ?? ''}`

/** "Pin · 7,3 km · Keller" */
export const pinMeta = (pin: MapPinRow, distance?: number) =>
	[
		m.mappin_kind(),
		distance === undefined ? undefined : distanceText(distance),
		pin.location?.name,
	]
		.filter(Boolean)
		.join(' · ')

/** What the search box looks in: the words shown for a site, not only its name. */
export const siteSearchText = (site: SiteListRow) =>
	[
		site.name,
		site.aliases,
		site.summary,
		siteCategoryLabel(site.category),
		site.condition && siteConditionLabel(site.condition),
		site.unconfirmed && m.site_unconfirmed(),
		site.access && siteAccessLabel(site.access),
		site.usage && siteUsageLabel(site.usage),
		...site.hazards.map(siteHazardLabel),
	]
		.filter(Boolean)
		.join(' ')

/** "Industrie · 7,3 km · Ruine" */
export const siteMeta = (site: SiteListRow, distance?: number) =>
	[
		siteCategoryLabel(site.category),
		distance === undefined ? undefined : distanceText(distance),
		site.condition && siteConditionLabel(site.condition),
		site.unconfirmed && m.site_unconfirmed(),
	]
		.filter(Boolean)
		.join(' · ')
