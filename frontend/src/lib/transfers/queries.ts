// Query options for transfers; keys under ["items", …] so item writes refresh them.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const itemTransferQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'transfer', itemId],
		queryFn: () => rpc.transfers.forItem({ itemId }),
	})

export const transferOverviewQuery = () =>
	queryOptions({
		queryKey: ['items', 'transfer-overview'],
		queryFn: () => rpc.transfers.overview(),
	})
