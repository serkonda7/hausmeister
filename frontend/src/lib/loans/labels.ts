// German labels for loans.

import { formatIsoDay, formatNumber } from 'shared/src/format'
import type { LoanRow } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'

export const loanStatusLabel = ({ status, mine }: Pick<LoanRow, 'status' | 'mine'>): string =>
	({
		requested: m.loans_status_requested,
		approved: m.loans_status_approved,
		out: mine ? m.loans_status_out : m.items_status_on_loan,
		returned: m.loans_status_returned,
		declined: m.loans_status_declined,
		cancelled: m.loans_status_cancelled,
	})[status]()

/** "Anna · bis 21.11.2026" / "Nachbar Tom · 3 Stück · überfällig seit 01.11.2026". */
export function loanSummary(l: LoanRow, opts: { unit?: string | null; stock?: boolean } = {}) {
	const parts = [l.borrower.name]
	if (opts.stock) parts.push(`${formatNumber(l.quantity, 3)}${opts.unit ? ` ${opts.unit}` : ''}`)
	if (l.dueOn)
		parts.push(
			l.overdue
				? m.loans_overdue_since({ date: formatIsoDay(l.dueOn) })
				: m.loans_due({ date: formatIsoDay(l.dueOn) }),
		)
	return parts.join(' · ')
}
