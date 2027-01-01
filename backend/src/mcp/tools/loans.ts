// Lending, and the people and contacts something can be lent to.
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import { checkoutInput, loanRefInput, requestLoanInput } from 'shared/src/loans/inputs'
import { listContacts } from '../../contacts/service'
import { listPrincipals } from '../../items/principals'
import {
	checkoutItem,
	getItemLoans,
	getLoanOverview,
	requestLoan,
	returnLoan,
} from '../../loans/service'
import { itemsDb } from '../../search/ready'
import { type Tool, tool } from '../tool'

const loanHints = {
	itemId: 'From search_items.',
	quantity: 'Only for stock items; default 1.',
	dueOn: 'YYYY-MM-DD; omit or null for no due date.',
	note: 'Max 500 characters.',
} as const

export const loanTools: Tool[] = [
	tool({
		name: 'get_item_loans',
		title: 'Ausleihen eines Gegenstands',
		description:
			'Open loans of one item with their loanId, how much is available, and whether the caller may check it out or request it.',
		input: type({ itemId: idSchema }),
		hints: { itemId: loanHints.itemId },
		handler: ({ ctx, data }) => getItemLoans(itemsDb(), ctx, data.itemId),
	}),
	tool({
		name: 'list_loans',
		title: 'Ausleihen auflisten',
		description:
			'Open loans concerning the caller: what they borrow (mine), requests for their items (requests) and what is lent out (lentOut, overdue first). Each has a loanId and the allowed actions.',
		input: type({}),
		handler: ({ ctx }) => getLoanOverview(itemsDb(), ctx),
	}),
	tool({
		name: 'list_contacts',
		title: 'Kontakte auflisten',
		description:
			'External contacts without an account (e.g. neighbours) who can borrow things, with ids.',
		input: type({}),
		needs: 'lending',
		handler: ({ ctx }) => listContacts(itemsDb(), ctx),
	}),
	tool({
		name: 'list_people',
		title: 'Personen auflisten',
		description:
			'Active users of the household with ids and roles, for owners, borrowers, assignees and user fields.',
		input: type({}),
		needs: 'people',
		handler: ({ ctx }) => listPrincipals(itemsDb(), ctx),
	}),
	tool({
		name: 'checkout_item',
		title: 'Gegenstand ausleihen',
		description:
			'Hands an item out right away and returns the loanId. Needs use rights; lending to others needs the lending right. Without them, use request_loan.',
		input: checkoutInput,
		hints: {
			...loanHints,
			borrower:
				'Omit = the caller. id from list_people (kind "user") or list_contacts (kind "contact").',
		},
		write: true,
		handler: ({ ctx, data }) => checkoutItem(itemsDb(), ctx, data),
	}),
	tool({
		name: 'request_loan',
		title: 'Ausleihe anfragen',
		description:
			"Asks the item's managers to lend it to the caller and returns the loanId. Use it when the caller may only view the item.",
		input: requestLoanInput,
		hints: loanHints,
		write: true,
		handler: ({ ctx, data }) => requestLoan(itemsDb(), ctx, data),
	}),
	tool({
		name: 'return_loan',
		title: 'Rückgabe eintragen',
		description: 'Marks a lent-out item as returned.',
		input: loanRefInput,
		hints: { loanId: 'From list_loans or get_item_loans.' },
		write: true,
		handler: ({ ctx, data }) => returnLoan(itemsDb(), ctx, data),
	}),
]
