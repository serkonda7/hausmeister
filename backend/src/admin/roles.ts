// Admin → users → roles: named sets of rights (shared/src/roles/rights.ts), one per user.
// A change applies to everyone with the role on their next request.
// Guards: the admin role can't be changed or deleted, a role in use can't be deleted.
import { and, asc, count, eq, gt, isNull } from 'drizzle-orm'
import {
	type CreateRoleInput,
	createRoleInput,
	type UpdateRoleInput,
	updateRoleInput,
} from 'shared/src/roles/inputs'
import { ADMIN_ROLE_ID, type Caller } from 'shared/src/roles/rights'
import { requireCan } from '../authz/actions'
import { type AuthCtx, callerOf } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { invites, roles, users } from '../db/schema'
import { recordEvent } from '../history/record'
import { HttpError } from '../http/errors'
import { parseInput } from '../items/errors'

export type RoleRow = Caller & {
	id: string
	name: string
	description: string | null
	/** Users with this role, disabled ones included. */
	userCount: number
	/** Open invites for it. */
	inviteCount: number
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase('de')

/** The admin role first, then by name. */
export function listRoles(db: AppDb, ctx: AuthCtx, now = new Date()): RoleRow[] {
	requireCan(ctx, 'admin')
	const userCounts = new Map(
		db
			.select({ role: users.role, n: count() })
			.from(users)
			.groupBy(users.role)
			.all()
			.map((r) => [r.role, r.n]),
	)
	const inviteCounts = new Map(
		db
			.select({ role: invites.role, n: count() })
			.from(invites)
			.where(openInvite(now))
			.groupBy(invites.role)
			.all()
			.map((r) => [r.role, r.n]),
	)
	return db
		.select()
		.from(roles)
		.orderBy(asc(roles.name))
		.all()
		.map((r) => ({
			id: r.id,
			name: r.name,
			description: r.description,
			...callerOf(r),
			userCount: userCounts.get(r.id) ?? 0,
			inviteCount: inviteCounts.get(r.id) ?? 0,
		}))
		.sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name, 'de'))
}

/** Neither used nor expired. */
export const openInvite = (now: Date) => and(isNull(invites.acceptedAt), gt(invites.expiresAt, now))

/** 404 for an unknown role. */
export function requireRoleRow(db: DbOrTx, id: string) {
	const role = db.select().from(roles).where(eq(roles.id, id)).get()
	if (!role) throw new HttpError(404, 'ROLE_NOT_FOUND')
	return role
}

function requireChangeable(db: DbOrTx, id: string) {
	const role = requireRoleRow(db, id)
	if (role.id === ADMIN_ROLE_ID) throw new HttpError(409, 'ROLE_FIXED')
	return role
}

function assertNameFree(db: DbOrTx, name: string, exceptId?: string) {
	const taken = db
		.select({ id: roles.id, name: roles.name })
		.from(roles)
		.all()
		.some((r) => r.id !== exceptId && nameKey(r.name) === nameKey(name))
	if (taken) throw new HttpError(409, 'ROLE_NAME_TAKEN')
}

export function createRole(db: AppDb, ctx: AuthCtx, raw: CreateRoleInput): { id: string } {
	requireCan(ctx, 'admin')
	const input = parseInput(createRoleInput, raw)
	return db.transaction((tx) => {
		assertNameFree(tx, input.name)
		const { id } = tx
			.insert(roles)
			.values({ name: input.name, description: input.description ?? null, ...input.rights })
			.returning({ id: roles.id })
			.get()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'role.created',
			diff: { roleId: id, name: input.name, rights: input.rights },
		})
		return { id }
	})
}

export function updateRole(db: AppDb, ctx: AuthCtx, raw: UpdateRoleInput) {
	requireCan(ctx, 'admin')
	const input = parseInput(updateRoleInput, raw)
	db.transaction((tx) => {
		const role = requireChangeable(tx, input.id)
		assertNameFree(tx, input.name, role.id)
		tx.update(roles)
			.set({ name: input.name, description: input.description ?? null, ...input.rights })
			.where(eq(roles.id, role.id))
			.run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'role.updated',
			diff: {
				roleId: role.id,
				name: { from: role.name, to: input.name },
				rights: { from: callerOf(role).rights, to: input.rights },
			},
		})
	})
}

/** Used and expired invites forget the role; an open one keeps it from being deleted. */
export function deleteRole(db: AppDb, ctx: AuthCtx, id: string, now = new Date()) {
	requireCan(ctx, 'admin')
	db.transaction((tx) => {
		const role = requireChangeable(tx, id)
		const used =
			tx.select({ id: users.id }).from(users).where(eq(users.role, id)).limit(1).get() ??
			tx
				.select({ id: invites.id })
				.from(invites)
				.where(and(eq(invites.role, id), openInvite(now)))
				.limit(1)
				.get()
		if (used) throw new HttpError(409, 'ROLE_IN_USE')
		tx.delete(roles).where(eq(roles.id, id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'role.deleted',
			diff: { roleId: id, name: role.name },
		})
	})
}
