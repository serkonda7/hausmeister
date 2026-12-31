// The sites and the family's pins that match a search, for the map and for the list.
import { useQuery } from '@tanstack/solid-query'
import { distanceMeters } from 'shared/src/sites/distance'
import { createMemo } from 'solid-js'
import { mapPinsQuery } from '~/lib/map-pins/queries'
import {
	DEFAULT_RADIUS_KM,
	filterPins,
	filterSites,
	type SiteListSearch,
} from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { type MapEntry, pinSearchText, siteSearchText } from './map-text'

const byName = (a: MapEntry, b: MapEntry) => a.name.localeCompare(b.name, 'de')

export function createEntryList(search: () => SiteListSearch) {
	const sitesQ = useQuery(() => sitesQuery())
	const pinsQ = useQuery(() => mapPinsQuery())
	const sites = steadyData(sitesQ)
	const pins = steadyData(pinsQ)
	const server = createSiteSearch(() => search().q?.trim() ?? '')

	const all = createMemo((): MapEntry[] => [...(sites() ?? []), ...(pins() ?? [])])
	/** The entry of `near`, looked up among all of them. */
	const reference = createMemo(() => {
		const { near } = search()
		return near ? all().find((e) => e.id === near) : undefined
	})
	/** In meters from the reference, if there is one. */
	const distance = (entry: MapEntry) => {
		const at = reference()
		return at ? distanceMeters(at, entry) : undefined
	}
	const shown = createMemo((): MapEntry[] => {
		const s = search()
		let list: MapEntry[] = [
			...filterSites(sites() ?? [], s, siteSearchText, server.found()),
			...filterPins(pins() ?? [], s, pinSearchText),
		].sort(byName)
		const at = reference()
		if (s.near) {
			const max = (s.radius ?? DEFAULT_RADIUS_KM) * 1000
			// Without the reference nothing matches.
			list = at ? list.filter((e) => distanceMeters(at, e) <= max) : []
		}
		// Stable: equal times or distances stay in name order.
		if (s.sort === 'updated') {
			return list.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		}
		if (s.sort === 'distance' && at) {
			return list.sort((a, b) => distanceMeters(at, a) - distanceMeters(at, b))
		}
		return list
	})

	const loading = () => sitesQ.isPending || pinsQ.isPending
	const error = () => sitesQ.error ?? pinsQ.error ?? undefined

	return {
		all,
		shown,
		reference,
		/** `near` names an entry that doesn't exist or isn't visible. */
		referenceMissing: () => !!search().near && !reference() && !loading() && !error(),
		distance,
		loading,
		/** The server's search may still find more. */
		searching: server.pending,
		searchFailed: server.failed,
		error,
	}
}
