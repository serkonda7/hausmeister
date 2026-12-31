// The saved filters of the map and the list of entries, one set for both, above the
// fields of the filter dialog.
import type { JSX } from 'solid-js'
import { SavedFilterFields } from '~/components/ui/saved-filter-fields'
import { fromSiteValues, toSiteValues } from '~/lib/sites/filter-presets'
import { isNarrowed, NO_FILTERS, type SiteFilterSearch } from '~/lib/sites/list-search'

export function SiteFilterPresets(props: {
	search: SiteFilterSearch
	/** Gets every filter, set or not. */
	onChange: (next: SiteFilterSearch) => void
	children: JSX.Element
}) {
	return (
		<SavedFilterFields
			table="sites"
			idPrefix="sitefilter"
			values={toSiteValues(props.search)}
			narrowed={isNarrowed(props.search)}
			normalize={(values) => toSiteValues(fromSiteValues(values))}
			onApply={(values) => {
				const next = fromSiteValues(values)
				props.onChange(next)
				return toSiteValues(next)
			}}
			onClear={() => props.onChange(NO_FILTERS)}
		>
			{props.children}
		</SavedFilterFields>
	)
}
