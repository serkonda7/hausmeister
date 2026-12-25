// Every day at 08:00 Europe/Berlin the job "reminders.dates" gives each manager of an item (managerAudience: owner, admins for household items, manage grantees) one inbox notice when a reminder date falls within REMINDER_NOTICE_DAYS days.
// One notice per person, item, field and date, read or not: a later run (or a restart) never repeats it; moving the date sends a new one.
// A service is announced ahead of time (maintenanceNoticeDays) and once more when it is due.
// Gone items (archived, given away, sold, disposed) get none.
// The same job sends the loan due and overdue notices (./loans.ts).
import { and, eq, inArray, notInArray, type SQL, sql } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { GONE_STATUSES } from 'shared/src/items/constants'
import { addDays, REMINDER_NOTICE_DAYS } from 'shared/src/reminders'
import { eligibleEditors } from '../authz'
import type { AppDb, DbOrTx } from '../db/client'
import { items, itemTypes, maintenanceTasks as tasks, notifications } from '../db/schema'
import { nextDailyInBerlin } from '../jobs/schedule'
import { addJobHandler, type JobRegistry } from '../jobs/worker'
import {
	DATE_REMINDER_KIND,
	maintenanceField,
	managerAudience,
	notify,
	withdrawNotices,
} from '../notifications/service'
import { sendLoanNotices } from './loans'

const DATE_REMINDER_JOB = 'reminders.dates'

const KEY = /^[a-z][a-z0-9_]{0,47}$/

type TypeRow = { id: string; parentId: string | null; fields: unknown }
type ReminderFields = Map<string, Map<string, string>>

/** Active reminder field keys and labels per type, including inherited dates. */
function reminderFieldsByType(rows: readonly TypeRow[]): ReminderFields {
	const byId = new Map(rows.map((r) => [r.id, r]))
	const out: ReminderFields = new Map()
	for (const r of rows) {
		const fields = new Map<string, string>()
		const seen = new Set<string>()
		for (let t: TypeRow | undefined = r; t && !seen.has(t.id); t = byId.get(t.parentId ?? '')) {
			seen.add(t.id)
			if (!Array.isArray(t.fields)) continue
			for (const raw of t.fields) {
				const f: Record<string, unknown> = raw
				if (f?.kind !== 'date' || f.reminder !== true || f.hidden === true) continue
				if (typeof f.key !== 'string' || !KEY.test(f.key) || fields.has(f.key)) continue
				fields.set(f.key, typeof f.label === 'string' ? f.label : f.key)
			}
		}
		if (fields.size) out.set(r.id, fields)
	}
	return out
}

export function loadReminderFields(db: DbOrTx): ReminderFields {
	return reminderFieldsByType(
		db
			.select({ id: itemTypes.id, parentId: itemTypes.parentId, fields: itemTypes.fields })
			.from(itemTypes)
			.all(),
	)
}

/** Items with a reminder date between `from` and `to` (inclusive, 'YYYY-MM-DD'); null when no type has a reminder field. */
export function reminderBetweenWhere(fields: ReminderFields, from: string, to: string): SQL | null {
	const typesByKey = new Map<string, string[]>()
	for (const [typeId, labels] of fields)
		for (const k of labels.keys()) typesByKey.set(k, [...(typesByKey.get(k) ?? []), typeId])
	if (typesByKey.size === 0) return null
	const parts = [...typesByKey].map(
		([key, typeIds]) =>
			and(
				inArray(items.typeId, typeIds),
				sql`json_extract(${items.attributes}, ${`$."${key}"`}) between ${from} and ${to}`,
			) as SQL,
	)
	return parts.length === 1 ? parts[0]! : (sql`(${sql.join(parts, sql` or `)})` as SQL)
}

/** Services close enough to be announced on `today`; the SQL form of maintenanceNoticeDays. */
export const maintenanceUpcomingWhere = (today: string): SQL =>
	sql`${tasks.dueOn} <= date(${today}, '+' || (case when ${tasks.every} = 0 then ${REMINDER_NOTICE_DAYS} else min(${REMINDER_NOTICE_DAYS}, ${tasks.every} * (case ${tasks.unit} when 'months' then 30 else 1 end) / 4) end) || ' days')`

function sendOnce(
	tx: DbOrTx,
	itemId: string,
	audience: string[],
	key: string,
	label: string,
	until: string,
	due = false,
) {
	const already = new Set(
		tx
			.select({ u: notifications.userId })
			.from(notifications)
			.where(
				and(
					eq(notifications.itemId, itemId),
					eq(notifications.kind, DATE_REMINDER_KIND),
					sql`json_extract(${notifications.payload}, '$.until') = ${until}`,
					sql`json_extract(${notifications.payload}, '$.field') = ${key}`,
					sql`coalesce(json_extract(${notifications.payload}, '$.due'), 0) = ${due ? 1 : 0}`,
				),
			)
			.all()
			.map((r) => r.u),
	)
	return notify(tx, {
		userIds: audience.filter((u) => !already.has(u)),
		kind: DATE_REMINDER_KIND,
		itemId,
		payload: { until, field: key, label, ...(due ? { due } : {}) },
	})
}

// Include missed services until completed or postponed. Losing edit access also ends assignment notifications.
function sendMaintenance(db: AppDb, today: string) {
	const rows = db
		.select({
			id: items.id,
			ownerKind: items.ownerKind,
			ownerId: items.ownerId,
			taskId: tasks.id,
			title: tasks.title,
			dueOn: tasks.dueOn,
			assigneeId: tasks.assigneeId,
		})
		.from(tasks)
		.innerJoin(items, eq(items.id, tasks.itemId))
		.where(
			and(
				eq(tasks.stopped, false),
				maintenanceUpcomingWhere(today),
				notInArray(items.status, [...GONE_STATUSES]),
			),
		)
		.all()
	let sent = 0
	const editors = new Map<string, Set<string>>()
	for (const it of rows) {
		let ids = editors.get(it.id)
		if (!ids) {
			ids = new Set(eligibleEditors(db, it.id).map((u) => u.id))
			editors.set(it.id, ids)
		}
		const audience = new Set(managerAudience(db, it).filter((id) => ids.has(id)))
		if (it.assigneeId && ids.has(it.assigneeId)) audience.add(it.assigneeId)
		const field = maintenanceField(it.taskId)
		const due = it.dueOn <= today
		sent += db.transaction((tx) => {
			const n = sendOnce(tx, it.id, [...audience], field, it.title, it.dueOn, due)
			// The due notice replaces the unread advance one.
			if (n && due) withdrawNotices(tx, it.id, DATE_REMINDER_KIND, { field, due: false })
			return n
		})
	}
	return sent
}

/** Sends the notices that are due on `today`. Returns how many were added. */
function sendDateReminderNotices(db: AppDb, today: string = isoDayInBerlin()): number {
	const end = addDays(today, REMINDER_NOTICE_DAYS)
	const fields = loadReminderFields(db)
	const where = reminderBetweenWhere(fields, today, end)
	let sent = sendMaintenance(db, today)
	if (!where) return sent
	const rows = db
		.select({
			id: items.id,
			typeId: items.typeId,
			ownerKind: items.ownerKind,
			ownerId: items.ownerId,
			attributes: items.attributes,
		})
		.from(items)
		.where(and(where, notInArray(items.status, [...GONE_STATUSES])))
		.all()
	for (const it of rows)
		db.transaction((tx) => {
			for (const [key, label] of fields.get(it.typeId) ?? []) {
				const until = it.attributes?.[key]
				if (typeof until !== 'string' || until < today || until > end) continue
				sent += sendOnce(tx, it.id, managerAudience(tx, it), key, label, until)
			}
		})
	return sent
}

export function addDateReminderJobs(registry: JobRegistry) {
	addJobHandler(
		registry,
		DATE_REMINDER_JOB,
		(_payload, { db }) => {
			const today = isoDayInBerlin()
			const n = sendDateReminderNotices(db, today) + sendLoanNotices(db, today)
			if (n) console.log(`[reminder] ${n} reminder(s) sent`)
		},
		{ maxAttempts: 3, recurring: { next: (now) => nextDailyInBerlin(now, 8) } },
	)
}
