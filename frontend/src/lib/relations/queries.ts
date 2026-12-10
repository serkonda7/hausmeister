// Query options for item relations; keys under ["items", …] so item writes refresh them.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const itemRelationsQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'relations', itemId],
		queryFn: () => rpc.relations.list({ itemId }),
	})
