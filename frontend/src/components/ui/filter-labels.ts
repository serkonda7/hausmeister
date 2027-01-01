import type { FilterLabels } from '@serkonda7/solid-components'
import { formatNumber } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'

/** The German texts of `FilterTable`, `FilterDialog` and the other filter parts of solid-components. */
export const FILTER_LABELS: FilterLabels = {
	quickSearch: m.common_search_placeholder(),
	results: m.filter_table_results(),
	filters: m.items_filter_button(),
	apply: m.filter_table_apply(),
	reset: m.items_filter_reset(),
	clearAll: m.items_filter_reset(),
	any: m.items_filter_any(),
	yes: m.filter_table_yes(),
	no: m.filter_table_no(),
	from: m.items_filter_min(),
	to: m.items_filter_max(),
	remove: m.common_remove(),
	removeFilter: m.filter_table_remove_filter(),
	appliedFilters: m.items_filter_active(),
	savedFilters: m.filter_table_saved(),
	save: m.common_save(),
	saveChanges: m.filter_table_save_changes(),
	saveNew: m.filter_table_save_new(),
	changed: m.filter_table_saved_changed(),
	saveName: m.filter_table_save_name(),
	replaceSavedFilterHint: m.items_presets_replace_hint(),
	cancel: m.common_cancel(),
	clearSavedFilter: m.filter_table_saved_clear(),
	deleteSavedFilter: `${m.filter_table_saved_delete()}:`,
	deleteSavedFilterQuestion: (name) => m.filter_table_saved_delete_question({ name }),
	delete: m.filter_table_delete(),
	showResults: (count) => m.items_filter_show({ count: formatNumber(count) }),
	close: m.common_close(),
}
