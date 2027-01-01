// The filters of the table of entries: search <-> the values of its FilterTable, which
// has the radius as German text.
import type {
	FilterTableSavedFilter,
	FilterTableValue,
	FilterTableValues,
} from '@serkonda7/solid-components'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
import { createMemo } from 'solid-js'
import type { useSavedFilters } from '~/lib/saved-filters'
import { fromSiteValues, toSiteValues } from './filter-presets'
import { parseRadius, type SiteFilterSearch } from './list-search'

export function toTableValues(s: SiteFilterSearch): FilterTableValues {
	const { radius, ...values } = toSiteValues(s)
	return {
		...values,
		...(radius && { radius: formatNumber(Number(radius), 6) }),
	}
}

const radiusOf = (value: FilterTableValue) => parseRadius(parseDecimalDe(String(value)))

/** For the radius's `validate`: whether it can't be read. */
export const isInvalidRadius = (value: FilterTableValue | undefined) =>
	value !== undefined && radiusOf(value) === undefined

/** All filters, set or not. A radius without a reference is dropped. */
export function fromTableValues({ radius, ...values }: FilterTableValues): SiteFilterSearch {
	const km = radius === undefined ? undefined : radiusOf(radius)
	return fromSiteValues({ ...values, ...(km && { radius: String(km) }) })
}

/** The stored filters, which the map's filter dialog has, too, as props of the table. */
export function savedTableFilters(stored: ReturnType<typeof useSavedFilters>) {
	const pairs = createMemo(() =>
		stored.savedFilters().map((f) => ({
			stored: f,
			shown: { ...f, values: toTableValues(fromSiteValues(f.values)) },
		})),
	)
	const savedFilters = createMemo(() => pairs().map((p) => p.shown))

	function onSavedFiltersChange(next: FilterTableSavedFilter[]) {
		const out = next.map((filter): FilterTableSavedFilter => {
			// The same object again for what didn't change, so that only the rest is sent.
			const same = pairs().find((p) => p.shown === filter)?.stored
			return (
				same ?? { name: filter.name, values: toSiteValues(fromTableValues(filter.values)) }
			)
		})
		void stored.onSavedFiltersChange(out)
	}
	return { savedFilters, onSavedFiltersChange }
}
