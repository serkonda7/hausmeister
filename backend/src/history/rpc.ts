// Procedure for an item's history (redaction rules: ./service.ts).
import { historyInput } from 'shared/src/items/inputs'
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { getItemHistory } from './service'

export const historyRpc = {
	/** HistoryPage, newest first. */
	forItem: procedure({ input: historyInput }, ({ ctx, data }) =>
		getItemHistory(itemsDb(), ctx, data),
	),
}
