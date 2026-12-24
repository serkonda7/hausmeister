// Admin → users: list, change role (./roles.ts), disable/enable, reset password.
// Every operation checks the admin role itself, so it is safe no matter which
// procedure or route calls it. Guards: the last active admin cannot be
// demoted or disabled, and nobody can disable themselves.
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import { ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import { endUserSessions, hashNewPassword, storePasswordHash } from '../auth/users'
import { can, requireCan } from '../authz/actions'
import { type AuthCtx, callerOf } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { roles, users } from '../db/schema'
import { recordEvent } from '../history/record'
import { HttpError } from '../http/errors'
import { requireRoleRow } from './roles'

export type AdminUserRow = {
	id: string
	username: string
	displayName: string
	role: string
	roleName: string
	/** The role allows owning items. */
	canOwn: boolean
	disabled: boolean
	createdAt: Date
	/** Latest session refresh (day precision, Better Auth refreshes daily); null if none. */
	lastActiveAt: Date | null
}

export function listUsers(db: AppDb, ctx: AuthCtx): AdminUserRow[] {
	requireCan(ctx, 'admin')
	const rows = db
		.select({
			id: users.id,
			username: users.username,
			displayName: users.displayName,
			role: roles,
			disabledAt: users.disabledAt,
			createdAt: users.createdAt,
			lastActive: sql<
				number | null
			>`(SELECT max(s.updated_at) FROM sessions s WHERE s.user_id = "users"."id")`,
		})
		.from(users)
		.innerJoin(roles, eq(roles.id, users.role))
		.orderBy(asc(users.displayName))
		.all()
	return rows.map((r) => ({
		id: r.id,
		username: r.username,
		displayName: r.displayName,
		role: r.role.id,
		roleName: r.role.name,
		canOwn: can(callerOf(r.role), 'items.write'),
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
			.where(and(eq(users.role, ADMIN_ROLE_ID), isNull(users.disabledAt)))
			.get()?.n ?? 0
	)
}

/** Would removing `target` from the active admins leave none? */
function isLastActiveAdmin(db: DbOrTx, target: { role: string; disabledAt: Date | null }) {
	return target.role === ADMIN_ROLE_ID && target.disabledAt === null && activeAdminCount(db) <= 1
}

export function changeRole(db: AppDb, ctx: AuthCtx, input: { userId: string; role: string }) {
	requireCan(ctx, 'admin')
	db.transaction((tx) => {
		const target = findUser(tx, input.userId)
		if (target.role === input.role) return
		const role = requireRoleRow(tx, input.role)
		if (isLastActiveAdmin(tx, target)) throw new HttpError(409, 'LAST_ADMIN')
		tx.update(users).set({ role: role.id }).where(eq(users.id, target.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'user.role_changed',
			diff: {
				userId: target.id,
				username: target.username,
				from: target.role,
				to: role.id,
				toName: role.name,
			},
		})
	})
}

export function setUserDisabled(
	db: AppDb,
	ctx: AuthCtx,
	input: { userId: string; disabled: boolean },
) {
	requireCan(ctx, 'admin')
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
	requireCan(ctx, 'admin')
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
