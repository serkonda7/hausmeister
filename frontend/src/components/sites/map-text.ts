// The one-line descriptions of a site on the map page.
import { formatIsoDay } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import { siteStatus } from 'shared/src/sites/constants'
import type { SiteListRow } from 'shared/src/sites/types'
import { siteCategoryLabel, siteStatusLabel } from '~/lib/sites/labels'

const km = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

export function distanceText(meters: number) {
	if (meters < 995) return m.mappage_distance_m({ value: Math.round(meters / 10) * 10 })
	return m.mappage_distance_km({
		value: km.format(meters < 9950 ? meters / 1000 : Math.round(meters / 1000)),
	})
}

/** "Industrie · 3 Besuche, zuletzt 18.10.2026"; guests get no visit data. */
export function siteMeta(site: SiteListRow, distance?: number) {
	const status = siteStatus(site)
	let state: string
	if (status === 'gone') state = siteStatusLabel(status)
	else if (status === 'planned') state = m.mappage_on_wishlist()
	else if (site.lastVisitOn) {
		const date = formatIsoDay(site.lastVisitOn)
		state =
			site.visitCount === 1
				? m.mappage_visits_one({ date })
				: m.mappage_visits({ count: site.visitCount, date })
	} else state = siteStatusLabel(status)
	return [
		siteCategoryLabel(site.category),
		distance === undefined ? undefined : distanceText(distance),
		state,
	]
		.filter(Boolean)
		.join(' · ')
}
