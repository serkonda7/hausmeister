// Procedures for loans.
// Rules (levels, borrower rights, visibility) and events: ./service.ts.
// Errors are ItemsError codes (LOAN_*, CONTACT_*).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import {
	approveLoanInput,
	checkoutInput,
	handOverLoanInput,
	loanRefInput,
	requestLoanInput,
	setLoanDueInput,
} from 'shared/src/loans/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import {
	approveLoan,
	cancelLoan,
	checkoutItem,
	declineLoan,
	getItemLoans,
	getLoanOverview,
	handOverLoan,
	requestLoan,
	returnLoan,
	setLoanDue,
} from './service'

export const loansRpc = {
	/** ItemLoans for the item page (view). */
	forItem: procedure({ input: type({ itemId: idSchema }) }, ({ ctx, data }) =>
		getItemLoans(itemsDb(), ctx, data.itemId),
	),

	/** LoanOverview: mine, requests to decide, lent out. */
	overview: procedure({}, ({ ctx }) => getLoanOverview(itemsDb(), ctx)),

	/** Use. Returns { loanId }. */
	checkout: procedure({ input: checkoutInput }, ({ ctx, data }) =>
		checkoutItem(itemsDb(), ctx, data),
	),

	/** View. Returns { loanId }. */
	request: procedure({ input: requestLoanInput }, ({ ctx, data }) =>
		requestLoan(itemsDb(), ctx, data),
	),

	approve: procedure({ input: approveLoanInput }, ({ ctx, data }) => {
		approveLoan(itemsDb(), ctx, data)
		return ok
	}),

	decline: procedure({ input: loanRefInput }, ({ ctx, data }) => {
		declineLoan(itemsDb(), ctx, data)
		return ok
	}),

	cancel: procedure({ input: loanRefInput }, ({ ctx, data }) => {
		cancelLoan(itemsDb(), ctx, data)
		return ok
	}),

	handOver: procedure({ input: handOverLoanInput }, ({ ctx, data }) => {
		handOverLoan(itemsDb(), ctx, data)
		return ok
	}),

	return: procedure({ input: loanRefInput }, ({ ctx, data }) => {
		returnLoan(itemsDb(), ctx, data)
		return ok
	}),

	setDue: procedure({ input: setLoanDueInput }, ({ ctx, data }) => {
		setLoanDue(itemsDb(), ctx, data)
		return ok
	}),
}
