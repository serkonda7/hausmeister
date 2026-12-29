import { FilterTable as BaseFilterTable, type FilterTableProps } from '@serkonda7/solid-components'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Icon } from '~/components/ui/icons'
import { isApplied } from '~/lib/saved-filters'

const read = <T,>(value: T | (() => T)): T =>
	typeof value === 'function' ? (value as () => T)() : value

/**
 * `FilterTable` from solid-components with German texts. With controlled
 * `filterValues`, the applied saved filter can also be deleted.
 */
export function FilterTable<TRow>(props: FilterTableProps<TRow>) {
	const saved = () => read(props.savedFilters) ?? []
	const applied = () => {
		const values = read(props.filterValues)
		return values && saved().find((f) => isApplied(f, values))
	}
	return (
		<div class="filter-table-frame">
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
				{...props}
			/>
			<Show when={applied()}>
				{(filter) => (
					<div class="filter-table-delete">
						<ConfirmButton
							label={m.filter_table_saved_delete()}
							question={m.filter_table_saved_delete_question({ name: filter().name })}
							variant="ghost"
							size="icon"
							ariaLabel={m.filter_table_saved_delete()}
							destructive
							onConfirm={() => {
								const { name } = filter()
								props.onSavedFiltersChange?.(saved().filter((f) => f.name !== name))
							}}
						>
							<Icon name="trash" size={16} />
						</ConfirmButton>
					</div>
				)}
			</Show>
		</div>
	)
}
