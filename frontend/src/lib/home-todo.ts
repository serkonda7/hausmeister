// The rows of "Zu erledigen" on the start page: what they say, which action they offer and their order.
import { formatIsoDay, formatNumber } from 'shared/src/format'
import type { LinkedItem } from 'shared/src/items/types'
import type { LoanListRow, LoanOverview } from 'shared/src/loans/types'
import { m } from 'shared/src/paraglide/messages'
import { daysBetween, LOAN_NOTICE_DAYS, type UpcomingDate } from 'shared/src/reminders'
import type { TransferListRow } from 'shared/src/transfers/types'
import type { RpcOutput } from '~/lib/rpc'

export type MaintenanceRow = RpcOutput<'maintenance', 'open'>[number]

export type TodoAction =
	| { kind: 'answerLoan' | 'handOver' | 'return'; loan: LoanListRow }
	| { kind: 'answerTransfer'; transfer: TransferListRow }
	| { kind: 'complete'; task: MaintenanceRow }

export type TodoRow = {
	key: string
	item: Pick<LinkedItem, 'id' | 'name' | 'typeIcon' | 'visible'>
	detail: string
	note: string | null
	/** Without a tone: `accent` waits for an answer, otherwise neutral. */
	pill: { label: string; tone?: 'destructive' | 'warning'; accent?: boolean }
	action?: TodoAction
}

type Sources = {
	loans?: LoanOverview
	incoming?: TransferListRow[]
	maintenance?: MaintenanceRow[]
	dates?: UpcomingDate[]
}

/** Days ahead that are marked as soon. */
const SOON_DAYS = 7

export function whenPill(day: string, today: string): TodoRow['pill'] {
	const left = daysBetween(today, day)
	if (left < 0)
		return {
			label:
				left === -1
					? m.home_todo_overdue_day()
					: m.home_todo_overdue_days({ count: -left }),
			tone: 'destructive',
		}
	const label =
		left === 0
			? m.home_todo_today()
			: left === 1
				? m.home_todo_tomorrow()
				: m.home_todo_in_days({ count: left })
	return { label, tone: left <= SOON_DAYS ? 'warning' : undefined }
}

/** Overdue first, then what waits for an answer or handover, then what has a date; the oldest first in each. */
export function todoRows(sources: Sources, today: string): TodoRow[] {
	const overdue: [string, TodoRow][] = []
	const waiting: [number, TodoRow][] = []
	const dated: [string, TodoRow][] = []
	const addDated = (day: string, row: Omit<TodoRow, 'pill'>) =>
		(day < today ? overdue : dated).push([day, { ...row, pill: whenPill(day, today) }])

	const seen = new Set<string>()
	const addLoan = (l: LoanListRow) => {
		if (seen.has(l.id)) return
		const name = l.borrower.name
		const row = (detail: string) => ({
			key: `loan:${l.id}`,
			item: l.item,
			detail:
				l.quantity === 1
					? detail
					: `${detail} · ${m.loans_quantity()}: ${formatNumber(l.quantity, 3)}`,
			note: l.note,
		})
		const wait = (kind: 'answerLoan' | 'handOver', detail: string, label: string) =>
			waiting.push([
				l.createdAt.getTime(),
				{ ...row(detail), pill: { label, accent: true }, action: { kind, loan: l } },
			])
		if (l.status === 'requested' && l.actions.approve)
			wait(
				'answerLoan',
				l.dueOn
					? m.home_todo_loan_request_due({ name, date: formatIsoDay(l.dueOn) })
					: m.home_todo_loan_request({ name }),
				m.home_todo_requested(),
			)
		else if (l.status === 'approved' && l.actions.handOver)
			wait(
				'handOver',
				l.mine ? m.home_todo_loan_pick_up() : m.home_todo_loan_hand_over({ name }),
				m.loans_status_approved(),
			)
		else if (l.status === 'out' && l.dueOn && daysBetween(today, l.dueOn) <= LOAN_NOTICE_DAYS) {
			const date = formatIsoDay(l.dueOn)
			addDated(l.dueOn, {
				...row(
					l.mine
						? m.home_todo_loan_return({ date })
						: m.home_todo_loan_return_from({ name, date }),
				),
				action: l.actions.return ? { kind: 'return', loan: l } : undefined,
			})
		} else return
		seen.add(l.id)
	}
	const { loans } = sources
	if (loans) for (const l of [...loans.requests, ...loans.lentOut, ...loans.mine]) addLoan(l)

	for (const t of sources.incoming ?? [])
		waiting.push([
			t.createdAt.getTime(),
			{
				key: `transfer:${t.id}`,
				item: t.item,
				detail: m.home_todo_transfer_from({ name: t.createdBy?.name ?? t.from.name }),
				note: t.note,
				pill: { label: m.home_todo_transfer(), accent: true },
				action: { kind: 'answerTransfer', transfer: t },
			},
		])

	for (const t of sources.maintenance ?? [])
		addDated(t.dueOn, {
			key: `maintenance:${t.id}`,
			item: { ...t.item, typeIcon: 'tool', visible: true },
			detail: `${m.home_todo_maintenance({ title: t.title, date: formatIsoDay(t.dueOn) })} · ${t.assignee ?? m.home_todo_unassigned()}`,
			note: null,
			action: { kind: 'complete', task: t },
		})

	for (const d of sources.dates ?? [])
		addDated(d.date, {
			key: `date:${d.item.id}:${d.field}`,
			item: { ...d.item, visible: true },
			detail: m.home_todo_date({ label: d.label, date: formatIsoDay(d.date) }),
			note: null,
		})

	const byDay = (a: [string, TodoRow], b: [string, TodoRow]) =>
		a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
	return [
		...overdue.sort(byDay),
		...waiting.sort((a, b) => a[0] - b[0]),
		...dated.sort(byDay),
	].map(([, row]) => row)
}
