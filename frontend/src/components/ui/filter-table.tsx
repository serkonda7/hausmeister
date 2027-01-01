import { FilterTable as BaseFilterTable, type FilterTableProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'

/** `FilterTable` from solid-components with German texts. */
export function FilterTable<TRow>(props: FilterTableProps<TRow>) {
	return (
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
			saveChangesLabel={m.filter_table_save_changes()}
			saveNewLabel={m.filter_table_save_new()}
			changedLabel={m.filter_table_saved_changed()}
			saveNameLabel={m.filter_table_save_name()}
			replaceSavedFilterHint={m.items_presets_replace_hint()}
			cancelLabel={m.common_cancel()}
			clearSavedFilterLabel={m.filter_table_saved_clear()}
			deleteSavedFilterLabel={`${m.filter_table_saved_delete()}:`}
			deleteSavedFilterQuestion={(name) => m.filter_table_saved_delete_question({ name })}
			deleteLabel={m.filter_table_delete()}
			columnCustomizerLabel={m.table_columns()}
			columnCustomizerTitle={m.table_columns_title()}
			columnCustomizerShowAllLabel={m.table_columns_show_all()}
			columnCustomizerFitLabel={m.table_columns_fit()}
			columnCustomizerResetLabel={m.table_columns_reset()}
			{...props}
		/>
	)
}
