// Procedures for the session and the caller's own account.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { asc, desc, eq } from 'drizzle-orm'
import type { Role } from '../authz/ctx'
import { getDb } from '../db/client'
import { groupMembers, groups, passkeys, users } from '../db/schema'
import { procedure } from '../rpc/procedure'
import { updateDisplayName } from './users'

export type SessionUser = {
	id: string
	username: string
	displayName: string
	role: Role
}

export const authRpc = {
	/** The signed-in, active user, or null. Safe to call when signed out. Also GET: index.html preloads it. */
	session: procedure({ public: true, get: true }, ({ ctx }): SessionUser | null => {
		if (!ctx) return null
		const u = getDb()
			.select({
				id: users.id,
				username: users.username,
				displayName: users.displayName,
				role: users.role,
			})
			.from(users)
			.where(eq(users.id, ctx.userId))
			.get()
		return u ?? null
	}),

	/** Role and group names of the caller. */
	profile: procedure({}, ({ ctx }) => {
		const groupNames = getDb()
			.select({ name: groups.name })
			.from(groups)
			.innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
			.where(eq(groupMembers.userId, ctx.userId))
			.orderBy(asc(groups.name))
			.all()
			.map((g) => g.name)
		return { role: ctx.role, groups: groupNames }
	}),

	/** Account page: change the caller's own display name. */
	updateDisplayName: procedure(
		{ input: type({ displayName: 'string <= 200' }) },
		({ ctx, data }) => ({
			displayName: updateDisplayName(getDb(), ctx.userId, data.displayName),
		}),
	),

	/** Account page: the caller's passkeys (no key material). */
	passkeys: procedure({}, ({ ctx }) =>
		getDb()
			.select({
				id: passkeys.id,
				name: passkeys.name,
				createdAt: passkeys.createdAt,
				deviceType: passkeys.deviceType,
			})
			.from(passkeys)
			.where(eq(passkeys.userId, ctx.userId))
			.orderBy(desc(passkeys.createdAt))
			.all(),
	),
}
