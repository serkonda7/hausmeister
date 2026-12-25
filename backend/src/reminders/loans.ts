// Due and overdue notices for loans that are out, sent by the daily job (./dates.ts). Inbox only.
//
//   loan.due_soon   one to three days before the due date (a third of the loan's length) until the date itself:
//                   to the borrower, or for a contact to whoever lent it (the managers if that account is gone or disabled).
//   loan.overdue    from the day after the due date, however late the job runs:
//                   to the borrower, whoever lent it and the item's managers.
//
// One notice per stage, person, loan and due date, read or not. Returning the loan or moving its date withdraws the unread ones.
// Gone items (archived, given away, sold, disposed) get none.
import { and, eq, isNotNull, isNull, lte, notInArray, sql } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { GONE_STATUSES } from 'shared/src/items/constants'
import { m } from 'shared/src/paraglide/messages'
import { addDays, daysBetween } from 'shared/src/reminders'
import { userName } from '../auth/names'
import type { AppDb, DbOrTx } from '../db/client'
import { contacts, items, type Loan, loans, notifications, users } from '../db/schema'
import {
	LOAN_DUE_KINDS,
	managerAudience,
	notify,
	withdrawLoanNotices,
} from '../notifications/service'

const MAX_LEAD_DAYS = 3

type Kind = (typeof LOAN_DUE_KINDS)[number]

function sendOnce(
	tx: DbOrTx,
	kind: Kind,
	loan: Loan & { dueOn: string },
	userIds: readonly string[],
	payload: Record<string, unknown>,
): number {
	const already = new Set(
		tx
			.select({ u: notifications.userId })
			.from(notifications)
			.where(
				and(
					eq(notifications.itemId, loan.itemId),
					eq(notifications.kind, kind),
					sql`json_extract(${notifications.payload}, '$.loanId') = ${loan.id}`,
					sql`json_extract(${notifications.payload}, '$.dueOn') = ${loan.dueOn}`,
				),
			)
			.all()
			.map((r) => r.u),
	)
	return notify(tx, {
		userIds: userIds.filter((u) => !already.has(u)),
		kind,
		itemId: loan.itemId,
		payload: { loanId: loan.id, dueOn: loan.dueOn, ...payload },
	})
}

function isActive(db: DbOrTx, userId: string): boolean {
	return !!db
		.select({ id: users.id })
		.from(users)
		.where(and(eq(users.id, userId), isNull(users.disabledAt)))
		.get()
}

/** Sends the loan notices that are due on `today`. Returns how many were added. */
export function sendLoanNotices(db: AppDb, today: string = isoDayInBerlin()): number {
	const rows = db
		.select({
			loan: loans,
			contactName: contacts.name,
			item: {
				id: items.id,
				name: items.name,
				ownerKind: items.ownerKind,
				ownerId: items.ownerId,
			},
		})
		.from(loans)
		.innerJoin(items, eq(items.id, loans.itemId))
		.leftJoin(contacts, eq(contacts.id, loans.borrowerContactId))
		.where(
			and(
				eq(loans.status, 'out'),
				isNotNull(loans.dueOn),
				lte(loans.dueOn, addDays(today, MAX_LEAD_DAYS)),
				notInArray(items.status, [...GONE_STATUSES]),
			),
		)
		.all()
	let sent = 0
	for (const { loan: row, contactName, item } of rows) {
		const dueOn = row.dueOn
		if (!dueOn) continue
		const loan = { ...row, dueOn }
		const overdue = dueOn < today
		const outDay = isoDayInBerlin(loan.outAt ?? loan.createdAt)
		if (!overdue) {
			const lead = Math.max(
				1,
				Math.min(MAX_LEAD_DAYS, Math.floor(daysBetween(outDay, dueOn) / 3)),
			)
			// Never on the day it went out: the borrower has just been told the date.
			if (today <= outDay || today < addDays(dueOn, -lead)) continue
		}
		sent += db.transaction((tx) => {
			const borrower = loan.borrowerUserId
			const itemName = item.name
			const kind: Kind = overdue ? 'loan.overdue' : 'loan.due_soon'
			let n = 0
			if (borrower) n += sendOnce(tx, kind, loan, [borrower], { itemName })
			if (overdue || !borrower) {
				const lentBy = loan.lentBy && isActive(tx, loan.lentBy) ? loan.lentBy : null
				const managers = overdue || !lentBy ? managerAudience(tx, item) : []
				const borrowerName = borrower
					? userName(tx, borrower)
					: (contactName ?? m.loans_contact_deleted())
				if (lentBy && lentBy !== borrower)
					n += sendOnce(tx, kind, loan, [lentBy], { borrowerName, itemName })
				n += sendOnce(
					tx,
					kind,
					loan,
					managers.filter((id) => id !== borrower && id !== lentBy),
					{ borrowerName },
				)
			}
			// The overdue notice replaces the unread advance one.
			if (n && overdue) withdrawLoanNotices(tx, item.id, loan.id, ['loan.due_soon'])
			return n
		})
	}
	return sent
}
