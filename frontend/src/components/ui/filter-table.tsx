import {
	FilterTable as BaseFilterTable,
	type FilterTableProps,
	type FilterTableSavedFilter,
} from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { createSignal } from 'solid-js'
import { ConfirmDialog } from '~/components/confirm-dialog'

const read = <T,>(value: T | (() => T)): T =>
	typeof value === 'function' ? (value as () => T)() : value

/** `FilterTable` from solid-components with German texts. Asks before deleting a saved filter. */
export function FilterTable<TRow>(props: FilterTableProps<TRow>) {
	const saved = () => read(props.savedFilters) ?? []
	/** The name of the saved filter to delete, once confirmed. */
	const [deleting, setDeleting] = createSignal<string>()

	function onSavedFiltersChange(next: FilterTableSavedFilter[]) {
		const removed = saved().find((f) => !next.some((n) => n.name === f.name))
		if (!removed) return props.onSavedFiltersChange?.(next)
		setDeleting(removed.name)
	}

	return (
		<>
			<BaseFilterTable
				quickSearchLabel={m.common_search_placeholder()}
				resultsLabel={m.filter_table_results()}
				filtersLabel={m.items_filter_button()}
				applyLabel={m.filter_table_apply()}
				resetLabel={m.items_filter_reset()}
				clearAllLabel={m.items_filter_reset()}
				anyLabel={m.items_filter_any()}
				yesLabel={m.filter_table_yes()}
				noLabel={m.filter_table_no()}
				fromLabel={m.items_filter_min()}
				toLabel={m.items_filter_max()}
				removeLabel={m.common_remove()}
				savedFiltersLabel={m.filter_table_saved()}
				saveLabel={m.common_save()}
				saveNameLabel={m.filter_table_save_name()}
				cancelLabel={m.common_cancel()}
				clearSavedFilterLabel={m.filter_table_saved_clear()}
				deleteSavedFilterLabel={`${m.filter_table_saved_delete()}:`}
				{...props}
				onSavedFiltersChange={onSavedFiltersChange}
			/>
			<ConfirmDialog
				open={deleting() !== undefined}
				onClose={() => setDeleting(undefined)}
				label={m.filter_table_saved_delete()}
				question={m.filter_table_saved_delete_question({ name: deleting() ?? '' })}
				destructive
				onConfirm={() =>
					props.onSavedFiltersChange?.(saved().filter((f) => f.name !== deleting()))
				}
			/>
		</>
	)
}
