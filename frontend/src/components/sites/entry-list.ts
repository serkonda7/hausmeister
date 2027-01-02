// The sites and the family's pins that match a search, for the map and for the list.
import { useQuery } from '@tanstack/solid-query'
import { SITE_ACCESS, SITE_CONDITIONS, SITE_USAGE } from 'shared/src/sites/constants'
import { distanceMeters } from 'shared/src/sites/distance'
import { createMemo } from 'solid-js'
import { mapPinsQuery } from '~/lib/map-pins/queries'
import {
	DEFAULT_RADIUS_KM,
	defaultDir,
	filterPins,
	filterSites,
	type SiteListSearch,
} from '~/lib/sites/list-search'
import { createSiteSearch, sitesQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'
import { entryKind, isPin, type MapEntry, pinSearchText, siteSearchText } from './map-text'

const byName = (a: MapEntry, b: MapEntry) => a.name.localeCompare(b.name, 'de')

const compare = (a: string | number, b: string | number) =>
	typeof a === 'number' && typeof b === 'number'
		? a - b
		: String(a).localeCompare(String(b), 'de')

/** Condition, access and usage sort as their filters list them. */
function sortValue(e: MapEntry, sort: SiteListSearch['sort'], distance: number | undefined) {
	switch (sort) {
		case 'updated':
			return e.updatedAt.getTime()
		case 'distance':
			return distance
		case 'summary':
			return isPin(e) || !e.summary ? undefined : e.summary
		case 'category':
			return entryKind(e)
		case 'condition':
			return isPin(e) || !e.condition ? undefined : SITE_CONDITIONS.indexOf(e.condition)
		case 'access':
			return isPin(e) || !e.access ? undefined : SITE_ACCESS.indexOf(e.access)
		case 'usage':
			return isPin(e) || !e.usage ? undefined : SITE_USAGE.indexOf(e.usage)
	}
}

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
		const sign = (s.dir ?? defaultDir(s.sort)) === 'asc' ? 1 : -1
		if (!s.sort) return sign > 0 ? list : list.reverse()
		// Stable: equal ones stay in name order. Those without a value come last either way.
		return list
			.map((entry) => ({ entry, value: sortValue(entry, s.sort, distance(entry)) }))
			.sort((a, b) =>
				a.value === undefined || b.value === undefined
					? Number(a.value === undefined) - Number(b.value === undefined)
					: sign * compare(a.value, b.value),
			)
			.map(({ entry }) => entry)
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
