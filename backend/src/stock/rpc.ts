// Procedures for stock. Logic and low-stock alerts: ./service.ts.
import { adjustStockInput } from 'shared/src/items/inputs'
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { adjustStock } from './service'

export const stockRpc = {
	/** Use. `delta` or `quantity` (a count) with a reason. Returns { quantity, version, lowStock }. */
	adjust: procedure({ input: adjustStockInput }, ({ ctx, data }) =>
		adjustStock(itemsDb(), ctx, data),
	),
}
