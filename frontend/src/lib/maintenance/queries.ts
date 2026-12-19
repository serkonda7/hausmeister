import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'
export const maintenanceQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'maintenance', itemId],
		queryFn: () => rpc.maintenance.list({ itemId }),
	})
