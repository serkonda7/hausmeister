// The sites and the family's pins that match a search, for the map and for the list.
import { useQuery } from '@tanstack/solid-query'
import { distanceMeters } from 'shared/src/sites/distance'
import { createMemo } from 'solid-js'
import { mapPinsQuery } from '~/lib/map-pins/queries'
import { filterPins, filterSites, type SiteListSearch } from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { createDevicePosition } from './map-position'
import { type MapEntry, pinSearchText, siteSearchText } from './map-text'

const byName = (a: MapEntry, b: MapEntry) => a.name.localeCompare(b.name, 'de')

export function createEntryList(search: () => SiteListSearch) {
	const sitesQ = useQuery(() => sitesQuery())
	const pinsQ = useQuery(() => mapPinsQuery())
	const sites = steadyData(sitesQ)
	const pins = steadyData(pinsQ)
	const server = createSiteSearch(() => search().q?.trim() ?? '')
	const device = createDevicePosition()

	const all = createMemo((): MapEntry[] => [...(sites() ?? []), ...(pins() ?? [])])
	const shown = createMemo((): MapEntry[] => {
		const s = search()
		const list: MapEntry[] = [
			...filterSites(sites() ?? [], s, siteSearchText, server.found()),
			...filterPins(pins() ?? [], s, pinSearchText),
		].sort(byName)
		// Stable: equal times stay in name order.
		if (s.sort === 'updated') {
			return list.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
		}
		const at = s.sort === 'distance' ? device.position() : undefined
		return at ? list.sort((a, b) => distanceMeters(at, a) - distanceMeters(at, b)) : list
	})

	return {
		all,
		shown,
		device,
		/** In meters, once the device's position is known. */
		distance: (entry: MapEntry) => {
			const at = device.position()
			return at ? distanceMeters(at, entry) : undefined
		},
		loading: () => sitesQ.isPending || pinsQ.isPending,
		/** The server's search may still find more. */
		searching: server.pending,
		searchFailed: server.failed,
		error: () => sitesQ.error ?? pinsQ.error ?? undefined,
	}
}
