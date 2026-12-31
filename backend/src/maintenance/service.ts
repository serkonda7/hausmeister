// Services of items: recurring or one-off tasks, and what was done (history with cost, note and documents).
// All of it is money information: only with `edit` on the item.
//
// A task with `every` 0 is one-off: completing it stops it.
// A repair recorded without a plan is a stopped one-off task with its single history entry, due the day it was done.
// Correcting or deleting history never moves a task's next date and never deletes attachment files.
// Maintenance writes no history events.
import { and, desc, eq, inArray, isNull, ne, notInArray, or, type SQL, sql } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { isValidIsoDate } from 'shared/src/iso-date'
import { GONE_STATUSES } from 'shared/src/items/constants'
import { nextMaintenanceDay } from 'shared/src/reminders'
import {
	type AuthCtx,
	eligibleEditors,
	itemLevels,
	moneyVisibleWhere,
	requireItemForCtx,
} from '../authz'
import { decodeCursor, encodeCursor } from '../cursor'
import type { AppDb, DbOrTx } from '../db/client'
import {
	attachments,
	items,
	maintenanceDocuments as docs,
	maintenanceHistory as history,
	maintenanceTasks as tasks,
	users,
} from '../db/schema'
import { conflict, ItemsError, notFound } from '../items/errors'
import { DATE_REMINDER_KIND, maintenanceField, withdrawNotices } from '../notifications/service'
import { maintenanceUpcomingWhere } from '../reminders/dates'
import type { Change } from './inputs'

const HISTORY_PAGE = 30

const entryColumns = {
	id: history.id,
	version: history.version,
	taskId: history.taskId,
	title: history.title,
	dueOn: history.dueOn,
	completedOn: history.completedOn,
	actor: users.displayName,
	costCents: history.costCents,
	note: history.note,
}

/** Each entry with its documents. Pass entries the caller may edit the item of. */
function withDocuments<T extends { id: string }>(db: DbOrTx, entries: readonly T[]) {
	const byEntry = new Map<string, { id: string; name: string }[]>()
	if (entries.length) {
		const links = db
			.select({ entry: docs.historyId, id: attachments.id, name: attachments.originalName })
			.from(docs)
			.innerJoin(attachments, eq(attachments.id, docs.attachmentId))
			.where(
				// One parameter, however long an item's history is.
				sql`${docs.historyId} in (select value from json_each(${JSON.stringify(entries.map((e) => e.id))}))`,
			)
			.all()
		for (const { entry, id, name } of links) {
			const doc = { id, name: name ?? id }
			const list = byEntry.get(entry)
			if (list) list.push(doc)
			else byEntry.set(entry, [doc])
		}
	}
	return entries.map((entry) => ({ ...entry, documents: byEntry.get(entry.id) ?? [] }))
}

const costSum = sql<number>`coalesce(sum(${history.costCents}), 0)`

export function listMaintenance(db: AppDb, ctx: AuthCtx, itemId: string) {
	requireItemForCtx(db, ctx, itemId, 'edit')
	const own = eq(tasks.itemId, itemId)
	const entries = db
		.select(entryColumns)
		.from(history)
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.leftJoin(users, eq(users.id, history.completedBy))
		.where(own)
		.orderBy(desc(history.completedOn), desc(history.createdAt), desc(history.id))
		.all()
	return {
		editors: eligibleEditors(db, itemId),
		tasks: db
			.select({
				id: tasks.id,
				version: tasks.version,
				title: tasks.title,
				every: tasks.every,
				unit: tasks.unit,
				dueOn: tasks.dueOn,
				assigneeId: tasks.assigneeId,
			})
			.from(tasks)
			.where(and(own, eq(tasks.stopped, false)))
			.orderBy(tasks.dueOn)
			.all(),
		history: withDocuments(db, entries),
		totalCents:
			db
				.select({ cents: costSum })
				.from(history)
				.innerJoin(tasks, eq(tasks.id, history.taskId))
				.where(own)
				.get()?.cents ?? 0,
	}
}

/**
 * Open tasks of every item the caller may edit and still has, the most overdue first.
 * `todo`: only those close enough to announce (or overdue) and assigned to the caller or nobody.
 */
export function listOpenMaintenance(
	db: AppDb,
	ctx: AuthCtx,
	input: { mine?: boolean; todo?: boolean },
	today: string = isoDayInBerlin(),
) {
	const rows = db
		.select({
			id: tasks.id,
			version: tasks.version,
			title: tasks.title,
			every: tasks.every,
			unit: tasks.unit,
			dueOn: tasks.dueOn,
			assigneeId: tasks.assigneeId,
			assignee: users.displayName,
			// Raw names: drizzle may leave columns unqualified inside a selected subquery.
			lastCompletedOn: sql<
				string | null
			>`(select max(h.completed_on) from maintenance_history h where h.task_id = maintenance_tasks.id)`,
			item: {
				id: items.id,
				name: items.name,
				ownerKind: items.ownerKind,
				ownerId: items.ownerId,
				visibility: items.visibility,
			},
		})
		.from(tasks)
		.innerJoin(items, eq(items.id, tasks.itemId))
		.leftJoin(users, eq(users.id, tasks.assigneeId))
		.where(
			and(
				eq(tasks.stopped, false),
				notInArray(items.status, [...GONE_STATUSES]),
				moneyVisibleWhere(ctx),
				input.mine ? eq(tasks.assigneeId, ctx.userId) : undefined,
				input.todo
					? and(
							maintenanceUpcomingWhere(today),
							or(eq(tasks.assigneeId, ctx.userId), isNull(tasks.assigneeId)),
						)
					: undefined,
			),
		)
		.orderBy(tasks.dueOn, items.nameSort, tasks.id)
		.all()
	const levels = itemLevels(
		db,
		ctx,
		rows.map((r) => r.item),
	)
	return rows.map(({ item, ...task }) => ({
		...task,
		item: { id: item.id, name: item.name, level: levels.get(item.id) ?? 'none' },
	}))
}

type HistoryCursor = { day: string; at: number; id: string }

const isHistoryCursor = (value: unknown): value is HistoryCursor => {
	const c = value as Partial<HistoryCursor> | null
	return typeof c?.day === 'string' && typeof c.at === 'number' && typeof c.id === 'string'
}

/** What was done on every item the caller may edit (gone ones too), newest first. */
export function listMaintenanceHistory(db: AppDb, ctx: AuthCtx, input: { cursor?: string }) {
	let after: SQL | undefined
	if (input.cursor) {
		const c = decodeCursor(input.cursor, isHistoryCursor)
		after = sql`(${history.completedOn}, ${history.createdAt}, ${history.id}) < (${c.day}, ${c.at}, ${c.id})`
	}
	const rows = db
		.select({
			...entryColumns,
			createdAt: history.createdAt,
			item: {
				id: items.id,
				name: items.name,
				ownerKind: items.ownerKind,
				ownerId: items.ownerId,
				visibility: items.visibility,
			},
		})
		.from(history)
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.innerJoin(items, eq(items.id, tasks.itemId))
		.leftJoin(users, eq(users.id, history.completedBy))
		.where(and(moneyVisibleWhere(ctx), after))
		.orderBy(desc(history.completedOn), desc(history.createdAt), desc(history.id))
		.limit(HISTORY_PAGE + 1)
		.all()
	const page = rows.slice(0, HISTORY_PAGE)
	const last = page.at(-1)
	const levels = itemLevels(
		db,
		ctx,
		page.map((r) => r.item),
	)
	return {
		entries: withDocuments(
			db,
			page.map(({ item, createdAt: _, ...entry }) => ({
				...entry,
				item: { id: item.id, name: item.name, level: levels.get(item.id) ?? 'none' },
			})),
		),
		nextCursor:
			rows.length > HISTORY_PAGE && last
				? encodeCursor({
						day: last.completedOn,
						at: last.createdAt.getTime(),
						id: last.id,
					} satisfies HistoryCursor)
				: null,
	}
}

/** Cost totals per calendar year over the history the caller may see, newest year first. */
export function maintenanceCostsByYear(db: AppDb, ctx: AuthCtx) {
	const year = sql<string>`substr(${history.completedOn}, 1, 4)`
	return db
		.select({ year, cents: costSum })
		.from(history)
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.innerJoin(items, eq(items.id, tasks.itemId))
		.where(and(moneyVisibleWhere(ctx), sql`${history.costCents} is not null`))
		.groupBy(year)
		.orderBy(desc(year))
		.all()
}

const invalid = () => new ItemsError(422, 'INVALID_INPUT')

/** The item's history entry with its task, at the version the caller read. */
function loadEntry(db: DbOrTx, itemId: string, entryId: string, version: number) {
	const row = db
		.select({ entry: history, every: tasks.every, stopped: tasks.stopped })
		.from(history)
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.where(and(eq(history.id, entryId), eq(tasks.itemId, itemId)))
		.get()
	if (!row) throw notFound()
	if (row.entry.version !== version) throw conflict()
	return row
}

function assertDocuments(db: DbOrTx, itemId: string, documents: string[]) {
	if (
		documents.length &&
		db
			.select({ id: attachments.id })
			.from(attachments)
			.where(and(eq(attachments.itemId, itemId), inArray(attachments.id, documents)))
			.all().length !== documents.length
	)
		throw invalid()
}

function linkDocuments(db: DbOrTx, historyId: string, documents: string[]) {
	if (documents.length)
		db.insert(docs)
			.values(documents.map((attachmentId) => ({ historyId, attachmentId })))
			.run()
}

export function changeMaintenance(db: AppDb, ctx: AuthCtx, data: Change) {
	const { itemId } = data
	requireItemForCtx(db, ctx, itemId, 'edit')
	return db.transaction((tx) => {
		const schedule = (input: Extract<Change, { action: 'create' | 'edit' }>) => {
			const { title, every, unit, assigneeId, dueOn } = input
			if (assigneeId && !eligibleEditors(db, itemId).some((u) => u.id === assigneeId))
				throw invalid()
			return { title, every, unit, assigneeId, dueOn }
		}
		if (data.action === 'create') {
			tx.insert(tasks)
				.values({ itemId, ...schedule(data) })
				.run()
			return true
		}
		if (data.action === 'record') {
			const { title, completedOn, costCents, note, documents } = data
			if (completedOn > isoDayInBerlin()) throw invalid()
			assertDocuments(tx, itemId, documents)
			const task = tx
				.insert(tasks)
				.values({
					itemId,
					title,
					dueOn: completedOn,
					every: 0,
					unit: 'months',
					stopped: true,
				})
				.returning({ id: tasks.id })
				.get()
			const { id } = tx
				.insert(history)
				.values({
					taskId: task.id,
					title,
					dueOn: completedOn,
					completedOn,
					completedBy: ctx.userId,
					costCents,
					note: note.trim() || null,
				})
				.returning({ id: history.id })
				.get()
			linkDocuments(tx, id, documents)
			return true
		}
		if (data.action === 'editEntry') {
			const { entryId, version, title, completedOn, costCents, note, documents } = data
			const { entry, every } = loadEntry(tx, itemId, entryId, version)
			// The same service is not done twice on one day.
			const twice = tx
				.select({ id: history.id })
				.from(history)
				.where(
					and(
						eq(history.taskId, entry.taskId),
						eq(history.completedOn, completedOn),
						ne(history.id, entry.id),
					),
				)
				.get()
			if (twice || completedOn > isoDayInBerlin()) throw invalid()
			assertDocuments(tx, itemId, documents)
			// A one-off done on its due date (every recorded repair) keeps the two dates together.
			const dueOn =
				every === 0 && entry.dueOn === entry.completedOn ? completedOn : entry.dueOn
			tx.update(history)
				.set({
					title,
					dueOn,
					completedOn,
					costCents,
					note: note.trim() || null,
					version: version + 1,
				})
				.where(eq(history.id, entry.id))
				.run()
			tx.delete(docs).where(eq(docs.historyId, entry.id)).run()
			linkDocuments(tx, entry.id, documents)
			return true
		}
		if (data.action === 'deleteEntry') {
			const { entry, every, stopped } = loadEntry(tx, itemId, data.entryId, data.version)
			tx.delete(history).where(eq(history.id, entry.id)).run()
			// A finished one-off is nothing but its entry. Deleting the task cascades, so only without others.
			if (
				every === 0 &&
				stopped &&
				!tx
					.select({ id: history.id })
					.from(history)
					.where(eq(history.taskId, entry.taskId))
					.get()
			)
				tx.delete(tasks).where(eq(tasks.id, entry.taskId)).run()
			return true
		}
		const match = and(eq(tasks.itemId, itemId), eq(tasks.id, data.taskId))
		const task = tx.select().from(tasks).where(match).get()
		if (!task) throw notFound()
		if (task.stopped || task.version !== data.version) throw conflict()
		const update = (patch: Partial<typeof tasks.$inferInsert>) => {
			const result = tx
				.update(tasks)
				.set({ ...patch, version: task.version + 1 })
				.where(and(match, eq(tasks.version, data.version)))
				.returning({ id: tasks.id })
				.get()
			if (!result) throw conflict()
			// Notices for the old date are settled; the daily job announces the new one.
			if (patch.stopped || (patch.dueOn && patch.dueOn !== task.dueOn))
				withdrawNotices(tx, itemId, DATE_REMINDER_KIND, {
					field: maintenanceField(task.id),
				})
		}
		switch (data.action) {
			case 'edit':
				update(schedule(data))
				break
			case 'stop':
				update({ stopped: true })
				break
			case 'postpone':
				if (data.dueOn <= task.dueOn || data.dueOn <= isoDayInBerlin()) throw invalid()
				update({ dueOn: data.dueOn })
				break
			case 'complete': {
				const { completedOn, costCents, note, documents } = data
				const next = task.every
					? nextMaintenanceDay(completedOn, task.every, task.unit)
					: null
				if (completedOn > isoDayInBerlin() || (next && !isValidIsoDate(next)))
					throw invalid()
				const last = tx
					.select({ day: history.completedOn })
					.from(history)
					.where(eq(history.taskId, task.id))
					.orderBy(desc(history.completedOn))
					.get()
				if (last && completedOn <= last.day) throw invalid()
				assertDocuments(tx, itemId, documents)
				update(next ? { dueOn: next } : { stopped: true })
				const { id } = tx
					.insert(history)
					.values({
						taskId: task.id,
						title: task.title,
						dueOn: task.dueOn,
						completedOn,
						completedBy: ctx.userId,
						costCents,
						note: note.trim() || null,
					})
					.returning({ id: history.id })
					.get()
				linkDocuments(tx, id, documents)
				break
			}
		}
		return true
	})
}
