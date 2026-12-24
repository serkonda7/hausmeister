// Admin → users: list, change role and map right, disable/enable, reset password.
// Every operation checks the admin role itself, so it is safe no matter which
// procedure or route calls it. Guards: the last active admin cannot be
// demoted or disabled, and nobody can disable themselves.
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import { requireRole } from '../auth/context'
import { endUserSessions, hashNewPassword, storePasswordHash } from '../auth/users'
import {
	type AuthCtx,
	defaultMapAccess,
	effectiveMapAccess,
	type MapAccess,
	type Role,
} from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { users } from '../db/schema'
import { recordEvent } from '../history/record'
import { HttpError } from '../http/errors'

export type AdminUserRow = {
	id: string
	username: string
	displayName: string
	role: Role
	mapAccess: MapAccess
	disabled: boolean
	createdAt: Date
	/** Latest session refresh (day precision, Better Auth refreshes daily); null if none. */
	lastActiveAt: Date | null
}

export function listUsers(db: AppDb, ctx: AuthCtx): AdminUserRow[] {
	requireRole(ctx, 'admin')
	const rows = db
		.select({
			id: users.id,
			username: users.username,
			displayName: users.displayName,
			role: users.role,
			mapAccess: users.mapAccess,
			disabledAt: users.disabledAt,
			createdAt: users.createdAt,
			lastActive: sql<
				number | null
			>`(SELECT max(s.updated_at) FROM sessions s WHERE s.user_id = "users"."id")`,
		})
		.from(users)
		.orderBy(asc(users.displayName))
		.all()
	return rows.map((r) => ({
		id: r.id,
		username: r.username,
		displayName: r.displayName,
		role: r.role,
		mapAccess: effectiveMapAccess(r.role, r.mapAccess),
		disabled: r.disabledAt !== null,
		createdAt: r.createdAt,
		lastActiveAt: r.lastActive === null ? null : new Date(r.lastActive),
	}))
}

function findUser(db: DbOrTx, userId: string) {
	const u = db
		.select({
			id: users.id,
			username: users.username,
			role: users.role,
			mapAccess: users.mapAccess,
			disabledAt: users.disabledAt,
		})
		.from(users)
		.where(eq(users.id, userId))
		.get()
	if (!u) throw new HttpError(404, 'NOT_FOUND')
	return u
}

function activeAdminCount(db: DbOrTx): number {
	return (
		db
			.select({ n: count() })
			.from(users)
			.where(and(eq(users.role, 'admin'), isNull(users.disabledAt)))
			.get()?.n ?? 0
	)
}

/** Would removing `target` from the active admins leave none? */
function isLastActiveAdmin(db: DbOrTx, target: { role: Role; disabledAt: Date | null }) {
	return target.role === 'admin' && target.disabledAt === null && activeAdminCount(db) <= 1
}

/** The map right goes back to what the new role usually gets, so a demoted member keeps no access by accident. */
export function changeRole(db: AppDb, ctx: AuthCtx, input: { userId: string; role: Role }) {
	requireRole(ctx, 'admin')
	db.transaction((tx) => {
		const target = findUser(tx, input.userId)
		if (target.role === input.role) return
		if (input.role !== 'admin' && isLastActiveAdmin(tx, target)) {
			throw new HttpError(409, 'LAST_ADMIN')
		}
		const mapAccess = defaultMapAccess(input.role)
		tx.update(users).set({ role: input.role, mapAccess }).where(eq(users.id, target.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'user.role_changed',
			diff: {
				userId: target.id,
				username: target.username,
				from: target.role,
				to: input.role,
				mapAccess,
			},
		})
	})
}

/** Admins always write on the map, so theirs cannot be changed. */
export function changeMapAccess(
	db: AppDb,
	ctx: AuthCtx,
	input: { userId: string; mapAccess: MapAccess },
) {
	requireRole(ctx, 'admin')
	db.transaction((tx) => {
		const target = findUser(tx, input.userId)
		if (target.role === 'admin') throw new HttpError(409, 'ADMIN_MAP_ACCESS')
		if (target.mapAccess === input.mapAccess) return
		tx.update(users).set({ mapAccess: input.mapAccess }).where(eq(users.id, target.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'user.map_access_changed',
			diff: {
				userId: target.id,
				username: target.username,
				from: target.mapAccess,
				to: input.mapAccess,
			},
		})
	})
}

export function setUserDisabled(
	db: AppDb,
	ctx: AuthCtx,
	input: { userId: string; disabled: boolean },
) {
	requireRole(ctx, 'admin')
	db.transaction((tx) => {
		const target = findUser(tx, input.userId)
		if (input.disabled === (target.disabledAt !== null)) return
		if (input.disabled) {
			if (target.id === ctx.userId) throw new HttpError(409, 'SELF_DISABLE')
			if (isLastActiveAdmin(tx, target)) throw new HttpError(409, 'LAST_ADMIN')
			tx.update(users).set({ disabledAt: new Date() }).where(eq(users.id, target.id)).run()
			endUserSessions(tx, target.id)
		} else {
			tx.update(users).set({ disabledAt: null }).where(eq(users.id, target.id)).run()
		}
		recordEvent(tx, {
			actorId: ctx.userId,
			action: input.disabled ? 'user.disabled' : 'user.enabled',
			diff: { userId: target.id, username: target.username },
		})
	})
}

/** Admin sets a new password; all of that user's sessions end. */
export async function resetUserPassword(
	db: AppDb,
	ctx: AuthCtx,
	input: { userId: string; password: string },
) {
	requireRole(ctx, 'admin')
	findUser(db, input.userId)
	const hash = await hashNewPassword(input.password)
	db.transaction((tx) => {
		const target = findUser(tx, input.userId)
		storePasswordHash(tx, target.id, hash)
		endUserSessions(tx, target.id)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'user.password_reset',
			diff: { userId: target.id, username: target.username },
		})
	})
}
