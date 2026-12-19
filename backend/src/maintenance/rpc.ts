import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { changeInput, listInput } from './inputs'
import { changeMaintenance, listMaintenance } from './service'

export const maintenanceRpc = {
	list: procedure({ input: listInput }, ({ ctx, data }) =>
		listMaintenance(itemsDb(), ctx, data.itemId),
	),
	change: procedure({ input: changeInput }, ({ ctx, data }) =>
		changeMaintenance(itemsDb(), ctx, data),
	),
}
