// In-app notices for stock, loans, transfers and date reminders are written in the caller’s transaction.
//
// Who hears about an item:
//   ownerAudience    the people the item belongs to: its user owner, or for household items every active user who may edit those (low stock).
//   managerAudience  the people who decide about it (loan requests): its user owner, or the admins for household items, plus everyone with a `manage` grant.
// Item names are read live and only when the reader can still see the item; the payload carries the other display data (names at the time).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { and, desc, eq, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm'
import type { JsonObject } from 'shared/src/items/types'
import type {
	NotificationEntry,
	NotificationKind,
	NotificationPage,
} from 'shared/src/notifications'
import { ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import { visibleItemsWhere } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import { decodeCursor, encodeCursor, isTimeCursor } from '../cursor'
import type { AppDb, DbOrTx } from '../db/client'
import { type Item, itemGrants, items, notifications, roles, users } from '../db/schema'
import { parseInput } from '../items/errors'

type AudienceItem = Pick<Item, 'id' | 'ownerKind' | 'ownerId'>

/** Active users among `ids`. */
function activeUsers(db: DbOrTx, ids: readonly string[]): string[] {
	if (ids.length === 0) return []
	return db
		.select({ id: users.id })
		.from(users)
		.where(and(inArray(users.id, [...new Set(ids)]), isNull(users.disabledAt)))
		.all()
		.map((u) => u.id)
}

/** Active users with a role that `where` matches. */
function usersWithRole(db: DbOrTx, where: SQL | undefined): string[] {
	return db
		.select({ id: users.id })
		.from(users)
		.innerJoin(roles, eq(roles.id, users.role))
		.where(and(where, isNull(users.disabledAt)))
		.all()
		.map((u) => u.id)
}

export function adminAudience(db: DbOrTx): string[] {
	return usersWithRole(db, eq(roles.id, ADMIN_ROLE_ID))
}

function ownerIds(item: AudienceItem): string[] {
	return item.ownerKind === 'user' && item.ownerId ? [item.ownerId] : []
}

export function ownerAudience(db: DbOrTx, item: AudienceItem): string[] {
	if (item.ownerKind === 'household')
		return usersWithRole(db, or(eq(roles.id, ADMIN_ROLE_ID), eq(roles.items, 'write')))
	return activeUsers(db, ownerIds(item))
}

export function managerAudience(db: DbOrTx, item: AudienceItem): string[] {
	const out = item.ownerKind === 'household' ? adminAudience(db) : ownerIds(item)
	const grants = db
		.select({ id: itemGrants.principalId })
		.from(itemGrants)
		.where(and(eq(itemGrants.itemId, item.id), eq(itemGrants.level, 'manage')))
		.all()
	return activeUsers(db, [...out, ...grants.map((g) => g.id)])
}

/**
 * Adds one notice per recipient (active users only, `exclude` left out, usually the actor).
 * With `dedupe`, a user who still has an unread notice of the same kind for the item gets no second one;
 * with `once`, a user who has one that matches this condition, read or not.
 */
export function notify(
	db: DbOrTx,
	n: {
		userIds: readonly string[]
		exclude?: string | null
		kind: NotificationKind
		itemId: string | null
		payload?: Record<string, unknown>
		dedupe?: boolean
		once?: SQL
	},
): number {
	let ids = activeUsers(
		db,
		n.userIds.filter((id) => id !== n.exclude),
	)
	const same = n.once ?? (n.dedupe ? isNull(notifications.readAt) : undefined)
	if (same && n.itemId && ids.length) {
		const has = new Set(
			db
				.select({ u: notifications.userId })
				.from(notifications)
				.where(
					and(
						eq(notifications.itemId, n.itemId),
						eq(notifications.kind, n.kind),
						same,
						inArray(notifications.userId, ids),
					),
				)
				.all()
				.map((r) => r.u),
		)
		ids = ids.filter((id) => !has.has(id))
	}
	if (ids.length === 0) return 0
	db.insert(notifications)
		.values(
			ids.map((userId) => ({
				userId,
				kind: n.kind,
				itemId: n.itemId,
				payload: n.payload ?? {},
			})),
		)
		.run()
	return ids.length
}

export const DATE_REMINDER_KIND = 'date.reminder' satisfies NotificationKind
/** The `field` of a service's date.reminder notices. */
export const maintenanceField = (taskId: string) => `maintenance:${taskId}`

/**
 * Matches the `portion` a stock.low notice was written for: a user id, null (the shared portion)
 * or undefined (an unsplit item, whose payload has none).
 */
export function portionWhere(portion: string | null | undefined): SQL {
	if (portion === undefined) return sql`json_type(${notifications.payload}, '$.portion') is null`
	if (portion === null) return sql`json_type(${notifications.payload}, '$.portion') = 'null'`
	return sql`json_extract(${notifications.payload}, '$.portion') = ${portion}`
}

/**
 * Removes unread notices of a kind for an item (e.g. low stock after a restock).
 * `only` narrows date reminders to one field, and to the advance (`due: false`) notices.
 * `where` narrows further (portionWhere).
 */
export function withdrawNotices(
	db: DbOrTx,
	itemId: string,
	kind: NotificationKind,
	only?: { field: string; due?: false },
	where?: SQL,
) {
	db.delete(notifications)
		.where(
			and(
				eq(notifications.itemId, itemId),
				eq(notifications.kind, kind),
				isNull(notifications.readAt),
				only && sql`json_extract(${notifications.payload}, '$.field') = ${only.field}`,
				only?.due === false
					? sql`json_extract(${notifications.payload}, '$.due') is null`
					: undefined,
				where,
			),
		)
		.run()
}

export const LOAN_DUE_KINDS = [
	'loan.due_soon',
	'loan.overdue',
] as const satisfies readonly NotificationKind[]

/** Removes unread due and overdue notices of one loan, or of every loan of the item. */
export function withdrawLoanNotices(
	db: DbOrTx,
	itemId: string,
	loanId?: string,
	kinds: readonly NotificationKind[] = LOAN_DUE_KINDS,
) {
	db.delete(notifications)
		.where(
			and(
				eq(notifications.itemId, itemId),
				inArray(notifications.kind, [...kinds]),
				isNull(notifications.readAt),
				loanId
					? sql`json_extract(${notifications.payload}, '$.loanId') = ${loanId}`
					: undefined,
			),
		)
		.run()
}

const listInput = type({
	'cursor?': 'string <= 200',
	'limit?': '1 <= number.integer <= 100',
})

export function unreadCount(db: AppDb, ctx: AuthCtx): number {
	return (
		db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(and(eq(notifications.userId, ctx.userId), isNull(notifications.readAt)))
			.get()?.n ?? 0
	)
}

/** Newest first, with the item (name, short code) where the caller can see it. */
export function listNotifications(
	db: AppDb,
	ctx: AuthCtx,
	raw: { cursor?: string; limit?: number } = {},
): NotificationPage {
	const input = parseInput(listInput, raw)
	const limit = input.limit ?? 30
	const conds: (SQL | undefined)[] = [eq(notifications.userId, ctx.userId)]
	if (input.cursor) {
		const c = decodeCursor(input.cursor, isTimeCursor)
		conds.push(
			or(
				lt(notifications.createdAt, new Date(c.at)),
				and(eq(notifications.createdAt, new Date(c.at)), lt(notifications.id, c.id)),
			),
		)
	}
	const rows = db
		.select({ n: notifications, itemName: items.name, shortCode: items.shortCode })
		.from(notifications)
		.leftJoin(items, and(eq(items.id, notifications.itemId), visibleItemsWhere(ctx)))
		.where(and(...conds))
		.orderBy(desc(notifications.createdAt), desc(notifications.id))
		.limit(limit + 1)
		.all()
	const page = rows.slice(0, limit)
	const last = page.at(-1)
	const entries: NotificationEntry[] = page.map((r) => ({
		id: r.n.id,
		kind: r.n.kind as NotificationKind,
		at: r.n.createdAt,
		read: !!r.n.readAt,
		item:
			r.n.itemId && r.itemName !== null
				? { id: r.n.itemId, name: r.itemName, shortCode: r.shortCode }
				: null,
		payload: (r.n.payload ?? {}) as JsonObject,
	}))
	return {
		entries,
		nextCursor:
			rows.length > limit && last
				? encodeCursor({ at: last.n.createdAt.getTime(), id: last.n.id })
				: null,
		unread: unreadCount(db, ctx),
	}
}

export const markReadInput = type({
	/** Omit to mark all as read. */
	'ids?': '(1 <= string <= 64)[] <= 200',
})

export function markNotificationsRead(
	db: AppDb,
	ctx: AuthCtx,
	raw: { ids?: string[] },
): { unread: number } {
	const input = parseInput(markReadInput, raw)
	db.update(notifications)
		.set({ readAt: new Date() })
		.where(
			and(
				eq(notifications.userId, ctx.userId),
				isNull(notifications.readAt),
				input.ids ? inArray(notifications.id, input.ids) : undefined,
			),
		)
		.run()
	return { unread: unreadCount(db, ctx) }
}
