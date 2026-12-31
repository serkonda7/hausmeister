// The writes behind a loan's buttons, with their toasts. Apart from loan-actions.tsx, so that the start page doesn't load its dialogs.
import type { LoanRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { useItemWrite } from '~/components/items/use-item-write'
import { rpc } from '~/lib/rpc'

export function useLoanSteps(loan: () => Pick<LoanRow, 'id' | 'mine'>, itemName: () => string) {
	const { write, busy } = useItemWrite({ inbox: true })
	const ref = () => ({ loanId: loan().id })
	const lent = () => m.loans_lent_toast({ name: itemName() })
	return {
		busy,
		approve: () => write(() => rpc.loans.approve(ref()), { success: m.loans_approved_toast() }),
		approveAndHandOver: () =>
			write(() => rpc.loans.approve({ ...ref(), handOver: true }), { success: lent() }),
		handOver: () =>
			write(() => rpc.loans.handOver(ref()), {
				success: loan().mine ? m.loans_borrowed_toast({ name: itemName() }) : lent(),
			}),
		giveBack: () =>
			write(() => rpc.loans.return(ref()), {
				success: m.loans_returned_toast({ name: itemName() }),
			}),
		decline: () => write(() => rpc.loans.decline(ref()), { success: m.loans_declined_toast() }),
		cancel: () => write(() => rpc.loans.cancel(ref()), { success: m.loans_cancelled_toast() }),
	}
}
