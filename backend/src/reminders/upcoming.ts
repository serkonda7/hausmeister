// Reminder dates of the items the caller sees, for the start page. Same window and fields as the daily notices (./dates.ts).
import { and, eq, notInArray } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { GONE_STATUSES } from 'shared/src/items/constants'
import { addDays, REMINDER_NOTICE_DAYS, type UpcomingDate } from 'shared/src/reminders'
import { type AuthCtx, visibleItemsWhere } from '../authz'
import type { AppDb } from '../db/client'
import { items, itemTypes } from '../db/schema'
import { loadReminderFields, reminderBetweenWhere } from './dates'

/** One entry per item and reminder field from `today` to REMINDER_NOTICE_DAYS ahead, by date, then item name. */
export function listUpcomingDates(
	db: AppDb,
	ctx: AuthCtx,
	today: string = isoDayInBerlin(),
): UpcomingDate[] {
	const end = addDays(today, REMINDER_NOTICE_DAYS)
	const fields = loadReminderFields(db)
	const where = reminderBetweenWhere(fields, today, end)
	if (!where) return []
	const rows = db
		.select({
			id: items.id,
			name: items.name,
			typeId: items.typeId,
			typeIcon: itemTypes.icon,
			attributes: items.attributes,
		})
		.from(items)
		.innerJoin(itemTypes, eq(itemTypes.id, items.typeId))
		.where(and(where, visibleItemsWhere(ctx), notInArray(items.status, [...GONE_STATUSES])))
		.orderBy(items.nameSort, items.id)
		.all()
	const out: UpcomingDate[] = []
	for (const { id, name, typeId, typeIcon, attributes } of rows)
		for (const [field, label] of fields.get(typeId) ?? []) {
			// The item matched through any of its fields; check each one.
			const date = attributes[field]
			if (typeof date !== 'string' || date < today || date > end) continue
			out.push({ item: { id, name, typeIcon }, field, label, date })
		}
	// The sort is stable: items stay in name order within a day.
	return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
