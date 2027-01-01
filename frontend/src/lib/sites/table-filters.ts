// The filters of the map and of the table of entries: search <-> the values of
// solid-components' filters, which have the radius as German text.
import type {
	FilterTableSavedFilter,
	FilterTableValue,
	FilterTableValues,
} from '@serkonda7/solid-components'
import { formatNumber, parseDecimalDe } from 'shared/src/format'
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

/** The saved filters, one set for the map and the table, as options of either. */
export function savedSiteFilters({
	savedFilters,
	onSavedFiltersChange,
	filterProps,
}: ReturnType<typeof useSavedFilters>) {
	return {
		get savedFilters() {
			return filterProps.savedFilters
		},
		savedFilterNameMaxLength: filterProps.savedFilterNameMaxLength,
		normalizeSaved: (values: FilterTableValues) => toTableValues(fromSiteValues(values)),
		onSavedFiltersChange: (next: FilterTableSavedFilter[]) => {
			const stored = savedFilters()
			return onSavedFiltersChange(
				// The same object again for what didn't change, so that only the rest is sent.
				next.map((f) =>
					stored.includes(f)
						? f
						: { name: f.name, values: toSiteValues(fromTableValues(f.values)) },
				),
			)
		},
	}
}
