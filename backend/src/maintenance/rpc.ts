import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { changeInput, historyInput, listInput, openInput } from './inputs'
import {
	changeMaintenance,
	listMaintenance,
	listMaintenanceHistory,
	listOpenMaintenance,
	maintenanceCostsByYear,
} from './service'

export const maintenanceRpc = {
	list: procedure({ input: listInput }, ({ ctx, data }) =>
		listMaintenance(itemsDb(), ctx, data.itemId),
	),
	open: procedure({ input: openInput }, ({ ctx, data }) =>
		listOpenMaintenance(itemsDb(), ctx, data),
	),
	history: procedure({ input: historyInput }, ({ ctx, data }) =>
		listMaintenanceHistory(itemsDb(), ctx, data),
	),
	costs: procedure({}, ({ ctx }) => maintenanceCostsByYear(itemsDb(), ctx)),
	change: procedure({ input: changeInput }, ({ ctx, data }) =>
		changeMaintenance(itemsDb(), ctx, data),
	),
}
