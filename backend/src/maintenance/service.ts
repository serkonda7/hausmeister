import { and, desc, eq, inArray } from 'drizzle-orm'
import { isoDayInBerlin } from 'shared/src/format'
import { isValidIsoDate } from 'shared/src/iso-date'
import { nextMaintenanceDay } from 'shared/src/reminders'
import { type AuthCtx, eligibleEditors, requireItemForCtx } from '../authz'
import type { AppDb } from '../db/client'
import {
	attachments,
	maintenanceDocuments as docs,
	maintenanceHistory as history,
	maintenanceTasks as tasks,
	users,
} from '../db/schema'
import { conflict, ItemsError, notFound } from '../items/errors'
import { DATE_REMINDER_KIND, maintenanceField, withdrawNotices } from '../notifications/service'
import type { Change } from './inputs'

export function listMaintenance(db: AppDb, ctx: AuthCtx, itemId: string) {
	requireItemForCtx(db, ctx, itemId, 'edit')
	const own = eq(tasks.itemId, itemId)
	const entries = db
		.select({
			id: history.id,
			taskId: history.taskId,
			title: history.title,
			dueOn: history.dueOn,
			completedOn: history.completedOn,
			actor: users.displayName,
			costCents: history.costCents,
			note: history.note,
		})
		.from(history)
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.leftJoin(users, eq(users.id, history.completedBy))
		.where(own)
		.orderBy(desc(history.completedOn), desc(history.createdAt))
		.all()
	const links = db
		.select({ entry: docs.historyId, id: docs.attachmentId })
		.from(docs)
		.innerJoin(history, eq(history.id, docs.historyId))
		.innerJoin(tasks, eq(tasks.id, history.taskId))
		.where(own)
		.all()
	const byEntry = new Map<string, string[]>()
	for (const { entry, id } of links) {
		const ids = byEntry.get(entry)
		if (ids) ids.push(id)
		else byEntry.set(entry, [id])
	}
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
		history: entries.map((entry) => ({
			...entry,
			documents: byEntry.get(entry.id) ?? [],
		})),
	}
}

const invalid = () => new ItemsError(422, 'INVALID_INPUT')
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
				const dueOn = nextMaintenanceDay(completedOn, task.every, task.unit)
				if (completedOn > isoDayInBerlin() || !isValidIsoDate(dueOn)) throw invalid()
				const last = tx
					.select({ day: history.completedOn })
					.from(history)
					.where(eq(history.taskId, task.id))
					.orderBy(desc(history.completedOn))
					.get()
				if (last && completedOn <= last.day) throw invalid()
				if (
					documents.length &&
					tx
						.select({ id: attachments.id })
						.from(attachments)
						.where(
							and(eq(attachments.itemId, itemId), inArray(attachments.id, documents)),
						)
						.all().length !== documents.length
				)
					throw invalid()
				update({ dueOn })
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
				if (documents.length)
					tx.insert(docs)
						.values(documents.map((attachmentId) => ({ historyId: id, attachmentId })))
						.run()
				break
			}
		}
		return true
	})
}
