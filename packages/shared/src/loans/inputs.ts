// Input schemas for loans and contacts (procedures and services).
import '../arktype.config'
import { type } from 'arktype'
import { isValidIsoDate } from '../iso-date'
import { idSchema } from '../items/inputs'

/** Optional text ends with `.pipe(nullIfEmpty).or('null')` at a `key?`: "" becomes null. */
const nullIfEmpty = type('string').pipe((v) => (v === '' ? null : v))

/** 'YYYY-MM-DD'; null clears it. */
export const dueOnSchema = type('string')
	.narrow((s, ctx) => isValidIsoDate(s) || ctx.reject({ message: 'invalid date' }))
	.or('null')
const quantity = type('0 < number <= 1000000000')

/** Who borrows: omitted means the caller. Guests can only borrow for themselves. */
export const borrowerInput = type({ kind: "'user'", id: idSchema }).or({
	kind: "'contact'",
	id: idSchema,
})
export type BorrowerInput = typeof borrowerInput.infer

/** Use: hands the item out right away. */
export const checkoutInput = type({
	itemId: idSchema,
	'borrower?': borrowerInput,
	'quantity?': quantity,
	'dueOn?': dueOnSchema,
	'note?': type('string.trim').to('string <= 500').pipe(nullIfEmpty).or('null'),
})
export type CheckoutInput = typeof checkoutInput.inferIn

/** View: asks the item's managers. */
export const requestLoanInput = type({
	itemId: idSchema,
	'quantity?': quantity,
	'dueOn?': dueOnSchema,
	'note?': type('string.trim').to('string <= 500').pipe(nullIfEmpty).or('null'),
})
export type RequestLoanInput = typeof requestLoanInput.inferIn

export const loanRefInput = type({ loanId: idSchema })
export type LoanRefInput = typeof loanRefInput.infer

/** Manage. `handOver` also hands it out (status out instead of approved). */
export const approveLoanInput = type({
	loanId: idSchema,
	'handOver?': 'boolean',
	'dueOn?': dueOnSchema,
})
export type ApproveLoanInput = typeof approveLoanInput.infer

export const handOverLoanInput = type({ loanId: idSchema, 'dueOn?': dueOnSchema })
export const setLoanDueInput = type({ loanId: idSchema, dueOn: dueOnSchema })

// --- Contacts -------------------------------------------------------------------
export const contactInput = type({
	name: type('string.trim').to('1 <= string <= 100'),
	'email?': type('string.trim')
		.to(type('string <= 200').matching(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'invalid email'))
		.pipe(nullIfEmpty)
		.or('null'),
	'phone?': type('string.trim').to('string <= 50').pipe(nullIfEmpty).or('null'),
	'notes?': type('string.trim').to('string <= 1000').pipe(nullIfEmpty).or('null'),
})
export type ContactInput = typeof contactInput.inferIn
export const updateContactInput = contactInput.merge({ id: idSchema })
export type UpdateContactInput = typeof updateContactInput.inferIn
