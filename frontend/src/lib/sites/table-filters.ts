// The filters of the table of entries: search <-> the values of its FilterTable. The
// reference of the radius is a list there, as the table has no field for a single choice.
import type { FilterTableSavedFilter, FilterTableValues } from '@serkonda7/solid-components'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { createMemo } from 'solid-js'
import type { useSavedFilters } from '~/lib/saved-filters'
import { fromSiteValues, toSiteValues } from './filter-presets'
import { parseRadius, type SiteFilterSearch } from './list-search'

export function toTableValues(s: SiteFilterSearch): FilterTableValues {
	const { near, radius, ...values } = toSiteValues(s)
	return {
		...values,
		...(near && { near: [near].flat() }),
		...(radius && { radius: formatNumber(Number(radius), 6) }),
	}
}

/** All filters, set or not, or what is wrong with the radius. Of several references the last counts. */
export function fromTableValues({
	near: references,
	radius: text,
	...values
}: FilterTableValues): SiteFilterSearch | 'radius' | 'reference' {
	const near = [references ?? []].flat().at(-1)
	const radius = text ? parseRadius(parseDecimalDe(String(text))) : undefined
	if (text && radius === undefined) return 'radius'
	if (text && !near) return 'reference'
	return fromSiteValues({
		...values,
		...(near && { near }),
		...(radius && { radius: String(radius) }),
	})
}

/** The stored filters, which the map's filter dialog has, too, as props of the table. */
export function savedTableFilters(
	stored: ReturnType<typeof useSavedFilters>,
	onInvalid: (problem: 'radius' | 'reference') => void,
) {
	const pairs = createMemo(() =>
		stored.savedFilters().map((f) => ({
			stored: f,
			shown: { ...f, values: toTableValues(fromSiteValues(f.values)) },
		})),
	)
	const savedFilters = createMemo(() => pairs().map((p) => p.shown))

	function onSavedFiltersChange(next: FilterTableSavedFilter[]) {
		const out: FilterTableSavedFilter[] = []
		for (const filter of next) {
			// The same object again for what didn't change, so that only the rest is sent.
			const same = pairs().find((p) => p.shown === filter)?.stored
			const filters = same ? undefined : fromTableValues(filter.values)
			if (typeof filters === 'string') return onInvalid(filters)
			out.push(same ?? { name: filter.name, values: toSiteValues(filters ?? {}) })
		}
		void stored.onSavedFiltersChange(out)
	}
	return { savedFilters, onSavedFiltersChange }
}
