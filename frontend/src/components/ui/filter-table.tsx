import { FilterTable as BaseFilterTable, type FilterTableProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { FILTER_LABELS } from './filter-labels'

/** `FilterTable` from solid-components with German texts. */
export function FilterTable<TRow>(props: FilterTableProps<TRow>) {
	return (
		<BaseFilterTable
			labels={FILTER_LABELS}
			columnCustomizerLabel={m.table_columns()}
			columnCustomizerTitle={m.table_columns_title()}
			columnCustomizerShowAllLabel={m.table_columns_show_all()}
			columnCustomizerFitLabel={m.table_columns_fit()}
			columnCustomizerResetLabel={m.table_columns_reset()}
			{...props}
		/>
	)
}
