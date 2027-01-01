// Notification kinds, their shapes and German text (shared by the inbox page and the server).
// The payload of each kind:
//   item_type.conflict  { typeId, typeName, fields }    to active admins
//   stock.low           { quantity, minQuantity, unit, portion? }
//     `portion` only for split items: the user id of a personal portion (the notice goes to that user), null for the shared one.
//     The numbers are then the portion's.
//   loan.requested      { actorName, quantity, dueOn }      to the item's managers
//   loan.approved       { actorName, dueOn }                to the borrower
//   loan.declined       { actorName }                       to the borrower
//   loan.due_soon       { loanId, dueOn, itemName?, borrowerName? }   shortly before the due date: to the borrower, or for a contact to whoever lent it
//   loan.overdue        { loanId, dueOn, itemName?, borrowerName? }   the day after: to the borrower, whoever lent it and the item's managers
//     `borrowerName` is set on the lending side only, `itemName` only for the borrower and lender (a manager reads the live name).
//   transfer.requested  { actorName, itemName }             to the new owner(s)
//   transfer.started    { actorName, toName }               to the owner, when someone else started it
//   transfer.accepted   { actorName }                       to whoever started it
//   transfer.declined   { actorName }                       to whoever started it
//   transfer.cancelled  { actorName }                       to the new owner(s)
//   date.reminder     { until, field, label, due? }              to the item's managers, ahead of the date (packages/shared/src/reminders.ts); `due`: a service that is due now

import { formatIsoDay, formatNumber } from './format'
import type { JsonObject } from './items/types'
import { m } from './paraglide/messages'

// eslint-disable-next-line typescript/no-unused-vars -- source of the type below
const NOTIFICATION_KINDS = [
	'item_type.conflict',
	'stock.low',
	'loan.requested',
	'loan.approved',
	'loan.declined',
	'loan.due_soon',
	'loan.overdue',
	'transfer.requested',
	'transfer.started',
	'transfer.accepted',
	'transfer.declined',
	'transfer.cancelled',
	'date.reminder',
] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export type NotificationEntry = {
	id: string
	kind: NotificationKind
	at: Date
	read: boolean
	/** Null when the item is gone or the reader can no longer see it. */
	item: { id: string; name: string; shortCode: string | null } | null
	payload: JsonObject
}

export type NotificationPage = {
	entries: NotificationEntry[]
	nextCursor: string | null
	unread: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const day = (v: unknown) =>
	typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatIsoDay(v) : ''

/** One German sentence for the inbox. `itemName` falls back to the payload's, then a placeholder. */
export function notificationText(n: Pick<NotificationEntry, 'kind' | 'item' | 'payload'>): string {
	const p = n.payload
	const name = n.item?.name ?? (str(p.itemName) || m.notifications_item_hidden())
	const actor = str(p.actorName) || m.history_unknown_actor()
	switch (n.kind) {
		case 'item_type.conflict':
			return m.notifications_type_conflict({
				typeName: str(p.typeName),
				fields: str(p.fields),
			})
		case 'stock.low':
			return (
				typeof p.portion === 'string'
					? m.notifications_stock_low_own
					: m.notifications_stock_low
			)({
				name,
				quantity: `${formatNumber(Number(p.quantity ?? 0), 3)}${p.unit ? ` ${str(p.unit)}` : ''}`,
				min: formatNumber(Number(p.minQuantity ?? 0), 3),
			})
		case 'loan.requested':
			return p.dueOn
				? m.notifications_loan_requested_due({ actor, name, due: day(p.dueOn) })
				: m.notifications_loan_requested({ actor, name })
		case 'loan.approved':
			return p.dueOn
				? m.notifications_loan_approved_due({ actor, name, due: day(p.dueOn) })
				: m.notifications_loan_approved({ actor, name })
		case 'loan.declined':
			return m.notifications_loan_declined({ actor, name })
		case 'loan.due_soon':
			return p.borrowerName
				? m.notifications_loan_due_soon_lender({
						borrower: str(p.borrowerName),
						name,
						date: day(p.dueOn),
					})
				: m.notifications_loan_due_soon({ name, date: day(p.dueOn) })
		case 'loan.overdue':
			return p.borrowerName
				? m.notifications_loan_overdue_lender({
						borrower: str(p.borrowerName),
						name,
						date: day(p.dueOn),
					})
				: m.notifications_loan_overdue({ name, date: day(p.dueOn) })
		case 'transfer.requested':
			return m.notifications_transfer_requested({ actor, name })
		case 'transfer.started':
			return m.notifications_transfer_started({ actor, name, to: str(p.toName) })
		case 'transfer.accepted':
			return m.notifications_transfer_accepted({ actor, name })
		case 'transfer.declined':
			return m.notifications_transfer_declined({ actor, name })
		case 'transfer.cancelled':
			return m.notifications_transfer_cancelled({ actor, name })
		case 'date.reminder':
			return (p.due ? m.notifications_maintenance_due : m.notifications_date_reminder)({
				name,
				label: str(p.label),
				date: day(p.until),
			})
		default:
			return name
	}
}
