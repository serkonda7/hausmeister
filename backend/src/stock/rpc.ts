// Procedures for stock. Logic and low-stock alerts: ./service.ts.
import { adjustStockInput, splitStockInput } from 'shared/src/items/inputs'
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { adjustStock, splitStock } from './service'

export const stockRpc = {
	/** Use. `delta` or `quantity` (a count) with a reason, on a split item for one portion. Returns { quantity, version, lowStock }. */
	adjust: procedure({ input: adjustStockInput }, ({ ctx, data }) =>
		adjustStock(itemsDb(), ctx, data),
	),
	/** Edit. Replaces the item's split (empty: ends it). Returns { version }. */
	split: procedure({ input: splitStockInput }, ({ ctx, data }) =>
		splitStock(itemsDb(), ctx, data),
	),
}
