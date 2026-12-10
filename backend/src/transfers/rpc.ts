// Procedures for ownership transfers. Rules and events: ./service.ts.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import { startTransferInput, transferRefInput } from 'shared/src/transfers/types'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import {
	acceptTransfer,
	cancelTransfer,
	declineTransfer,
	forceTransfer,
	getItemTransfer,
	getTransferOverview,
	startTransfer,
} from './service'

export const transfersRpc = {
	/** TransferRow | null: the item's pending transfer (managers, starter, new owner). */
	forItem: procedure({ input: type({ itemId: idSchema }) }, ({ ctx, data }) =>
		getItemTransfer(itemsDb(), ctx, data.itemId),
	),

	/** TransferOverview: offers to me, offers I made. */
	overview: procedure({}, ({ ctx }) => getTransferOverview(itemsDb(), ctx)),

	/** Manage. Returns { transferId }. */
	start: procedure({ input: startTransferInput }, ({ ctx, data }) =>
		startTransfer(itemsDb(), ctx, data),
	),

	accept: procedure({ input: transferRefInput }, ({ ctx, data }) => {
		acceptTransfer(itemsDb(), ctx, data)
		return ok
	}),

	decline: procedure({ input: transferRefInput }, ({ ctx, data }) => {
		declineTransfer(itemsDb(), ctx, data)
		return ok
	}),

	cancel: procedure({ input: transferRefInput }, ({ ctx, data }) => {
		cancelTransfer(itemsDb(), ctx, data)
		return ok
	}),

	/** Admin only (checked in the service). */
	force: procedure({ input: transferRefInput }, ({ ctx, data }) => {
		forceTransfer(itemsDb(), ctx, data)
		return ok
	}),
}
