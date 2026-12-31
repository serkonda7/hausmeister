// The user's saved filters of the items list: what the shared dialog does with them.
import { useQueryClient } from '@tanstack/solid-query'
import { errorCode } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import type { SavedFilterValues } from 'shared/src/saved-filters'
import { SavedFilterPresets } from '~/components/saved-filter-presets'
import { showToast } from '~/components/ui/toast'
import { itemTypeQuery } from '~/lib/item-types/queries'
import {
	dropOutdated,
	fromPresetValues,
	samePreset,
	toPresetValues,
} from '~/lib/items/filter-presets'
import { activeFilterCount, type ItemsSearch, patchSearch } from '~/lib/items/list-search'

export function ItemFilterPresets(props: {
	search: ItemsSearch
	onChange: (next: ItemsSearch) => void
}) {
	const qc = useQueryClient()

	/** Without a type or fields deleted since it was saved. */
	async function current(stored: SavedFilterValues): Promise<SavedFilterValues> {
		const s = fromPresetValues(stored)
		if (!s.type) return toPresetValues(s)
		try {
			const type = await qc.fetchQuery({ ...itemTypeQuery(s.type), staleTime: 0 })
			return toPresetValues(dropOutdated(s, type.effectiveFields))
		} catch (err) {
			if (errorCode(err) === 'NOT_FOUND') return toPresetValues(dropOutdated(s, null))
			throw err
		}
	}

	return (
		<SavedFilterPresets
			table="items"
			values={toPresetValues(props.search)}
			canSave={!!props.search.q || activeFilterCount(props.search) > 0}
			normalize={(stored) => toPresetValues(fromPresetValues(stored))}
			prepare={current}
			onApply={(values, stored) => {
				const next = fromPresetValues(values)
				const { sort, view } = props.search
				props.onChange(patchSearch(next, { sort, view }))
				if (!samePreset(next, fromPresetValues(stored)))
					showToast({ title: m.items_presets_outdated() })
			}}
		/>
	)
}
