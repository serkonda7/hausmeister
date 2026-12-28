// The one-line descriptions of a site on the map page.
import { m } from 'shared/src/paraglide/messages'
import type { SiteListRow } from 'shared/src/sites/types'
import { siteAccessLabel, siteCategoryLabel, siteConditionLabel } from '~/lib/sites/labels'

const km = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false })

export function distanceText(meters: number) {
	if (meters < 995) return m.mappage_distance_m({ value: Math.round(meters / 10) * 10 })
	return m.mappage_distance_km({
		value: km.format(meters < 9950 ? meters / 1000 : Math.round(meters / 1000)),
	})
}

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
