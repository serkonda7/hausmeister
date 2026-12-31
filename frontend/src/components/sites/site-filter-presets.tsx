// The saved filters of the map and the list of entries, one set for both.
import { SavedFilterPresets } from '~/components/saved-filter-presets'
import { fromSiteValues, toSiteValues } from '~/lib/sites/filter-presets'
import { isNarrowed, type SiteFilterSearch } from '~/lib/sites/list-search'

export function SiteFilterPresets(props: {
	search: SiteFilterSearch
	/** Gets every filter, set or not. */
	onChange: (next: SiteFilterSearch) => void
}) {
	return (
		<SavedFilterPresets
			table="sites"
			values={toSiteValues(props.search)}
			canSave={isNarrowed(props.search)}
			normalize={(stored) => toSiteValues(fromSiteValues(stored))}
			onApply={(values) => props.onChange(fromSiteValues(values))}
		/>
	)
}
