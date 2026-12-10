// Query options for loans and contacts.
// Loan keys live under ["items", …], so every item write (useItemWrite invalidates ["items"]) refreshes them too.
import { queryOptions } from '@tanstack/solid-query'
import { rpc } from '~/lib/rpc'

export const itemLoansQuery = (itemId: string) =>
	queryOptions({
		queryKey: ['items', 'loans', itemId],
		queryFn: () => rpc.loans.forItem({ itemId }),
	})

export const loanOverviewQuery = () =>
	queryOptions({ queryKey: ['items', 'loan-overview'], queryFn: () => rpc.loans.overview() })

/** Admin/member only. */
export const contactsQuery = () =>
	queryOptions({ queryKey: ['contacts'], queryFn: () => rpc.contacts.list() })
