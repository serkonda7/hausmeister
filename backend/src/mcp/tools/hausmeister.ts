// The household tools: items, places, loans and maintenance. No deletes, sharing or administration.
import type { Tool } from '../tool'
import { itemTools } from './items'
import { loanTools } from './loans'
import { maintenanceTools } from './maintenance'
import { placeTools } from './places'

export const hausmeisterTools: Tool[] = [
	...itemTools,
	...placeTools,
	...loanTools,
	...maintenanceTools,
]
