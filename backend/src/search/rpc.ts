// Procedures for item lists, search, filter metadata and the item picker.
import { pickItemsInput, searchFiltersInput, searchItemsInput } from 'shared/src/items/inputs'
import { procedure } from '../rpc/procedure'
import { pickItems, searchFacets, searchItems } from './query'
import { itemsDb } from './ready'

export const searchRpc = {
	/** The one list query: ItemPage (rows, nextCursor, total, sort, mode). */
	items: procedure({ input: searchItemsInput }, ({ ctx, data }) =>
		searchItems(itemsDb(), ctx, data),
	),

	/** SearchFacets for the filter controls (same filters as `items`). */
	facets: procedure({ input: searchFiltersInput }, ({ ctx, data }) =>
		searchFacets(itemsDb(), ctx, data),
	),

	/** Item reference picker: PickedItem[] (max 20, visible, not gone). */
	pick: procedure({ input: pickItemsInput }, ({ ctx, data }) => pickItems(itemsDb(), ctx, data)),
}
