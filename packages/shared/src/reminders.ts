// Date reminders share a calendar window across the daily job, item detail and search.
export const REMINDER_NOTICE_DAYS = 30
/** A loan's return is announced at most this many days ahead. */
export const LOAN_NOTICE_DAYS = 3

/** A reminder date of an item (rpc.reminders.upcoming): warranty, inspection and the like. */
export type UpcomingDate = {
	item: { id: string; name: string; typeIcon: string | null }
	/** Key and label of the date field. */
	field: string
	label: string
	/** 'YYYY-MM-DD', today at the earliest. */
	date: string
}

const DAY_MS = 86_400_000
const utcDay = (day: string) => Date.parse(`${day}T00:00:00Z`)

/** 'YYYY-MM-DD' plus n calendar days. */
export function addDays(day: string, n: number): string {
	return new Date(utcDay(day) + n * DAY_MS).toISOString().slice(0, 10)
}

/** Calendar days from `today` to `day` (negative when it is past). */
export function daysBetween(today: string, day: string): number {
	return Math.round((utcDay(day) - utcDay(today)) / DAY_MS)
}

export type DateReminderState =
	| { state: 'active'; daysLeft: number }
	| { state: 'ending'; daysLeft: number }
	| { state: 'expired'; daysAgo: number }

/** Where a reminder date `until` stands on `today`; null for a malformed day. */
export function reminderState(until: unknown, today: string): DateReminderState | null {
	if (typeof until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return null
	const left = daysBetween(today, until)
	if (Number.isNaN(left)) return null
	if (left < 0) return { state: 'expired', daysAgo: -left }
	return left <= REMINDER_NOTICE_DAYS
		? { state: 'ending', daysLeft: left }
		: { state: 'active', daysLeft: left }
}

/**
 * How many days ahead a service is announced: a quarter of its interval, at most REMINDER_NOTICE_DAYS.
 * Otherwise a weekly service would be announced again the day after it was done.
 * A one-off task (`every` 0) has no interval to repeat: REMINDER_NOTICE_DAYS.
 */
export function maintenanceNoticeDays(every: number, unit: 'days' | 'months'): number {
	if (every === 0) return REMINDER_NOTICE_DAYS
	return Math.min(REMINDER_NOTICE_DAYS, Math.floor((every * (unit === 'months' ? 30 : 1)) / 4))
}

/** Service intervals start on completion. Clamp month ends to the last valid day. */
export function nextMaintenanceDay(day: string, every: number, unit: 'days' | 'months') {
	if (unit === 'days') return addDays(day, every)
	const date = new Date(utcDay(day))
	const original = date.getUTCDate()
	date.setUTCMonth(date.getUTCMonth() + every + 1, 0)
	date.setUTCDate(Math.min(original, date.getUTCDate()))
	return date.toISOString().slice(0, 10)
}
