// The user's saved filters of the items list, above the fields of the filter dialog.
import { useQueryClient } from '@tanstack/solid-query'
import { errorCode } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import type { SavedFilterValues } from 'shared/src/saved-filters'
import { type JSX, onCleanup } from 'solid-js'
import { SavedFilterFields } from '~/components/ui/saved-filter-fields'
import { showToast } from '~/components/ui/toast'
import { itemTypeQuery } from '~/lib/item-types/queries'
import {
	dropOutdated,
	fromPresetValues,
	samePreset,
	toPresetValues,
} from '~/lib/items/filter-presets'
import { activeFilterCount, type ItemsSearch, patchSearch } from '~/lib/items/list-search'
import { runAction } from '~/lib/run-action'

export function ItemFilterPresets(props: {
	search: ItemsSearch
	onChange: (next: ItemsSearch) => void
	children: JSX.Element
}) {
	const qc = useQueryClient()
	/** Counts the picks; closing the dialog drops the one still loading. */
	let latest = 0
	onCleanup(() => latest++)

	/** Without a type or fields deleted since it was saved. */
	async function current(s: ItemsSearch): Promise<ItemsSearch> {
		if (!s.type) return s
		try {
			const type = await qc.fetchQuery({ ...itemTypeQuery(s.type), staleTime: 0 })
			return dropOutdated(s, type.effectiveFields)
		} catch (err) {
			if (errorCode(err) === 'NOT_FOUND') return dropOutdated(s, null)
			throw err
		}
	}

	async function apply(values: SavedFilterValues) {
		const pick = ++latest
		const before = props.search
		const saved = fromPresetValues(values)
		const next = await runAction(() => current(saved))
		// Closed, picked another one or changed a filter in the meantime.
		if (!next || pick !== latest || !samePreset(before, props.search)) return
		props.onChange(patchSearch(next, { sort: props.search.sort, view: props.search.view }))
		if (!samePreset(next, saved)) showToast({ title: m.items_presets_outdated() })
		return toPresetValues(next)
	}

	return (
		<SavedFilterFields
			table="items"
			idPrefix="filter"
			values={toPresetValues(props.search)}
			narrowed={!!props.search.q || activeFilterCount(props.search) > 0}
			normalize={(values) => toPresetValues(fromPresetValues(values))}
			onApply={apply}
			onClear={() => {
				latest++
				props.onChange(
					patchSearch({}, { sort: props.search.sort, view: props.search.view }),
				)
			}}
		>
			{props.children}
		</SavedFilterFields>
	)
}
