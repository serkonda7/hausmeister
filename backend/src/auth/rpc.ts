// Procedures for the session and the caller's own account.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { desc, eq } from 'drizzle-orm'
import { BOTTOM_NAVS, type BottomNav } from 'shared/src/bottom-nav'
import type { Caller } from 'shared/src/roles/rights'
import { canOpenMap } from '../authz/sites'
import { getDb } from '../db/client'
import { passkeys, users } from '../db/schema'
import { procedure } from '../rpc/procedure'
import { googleRpc } from './google-rpc'
import { updateBottomNav, updateDisplayName } from './users'

export type SessionUser = Caller & {
	id: string
	username: string
	displayName: string
	/** The map has something to show: the right to it, or a site shared with the user. */
	canOpenMap: boolean
	bottomNav: BottomNav
}

export const authRpc = {
	...googleRpc,
	/** The signed-in, active user, or null. Safe to call when signed out. Also GET: index.html preloads it. */
	session: procedure({ public: true, get: true }, ({ ctx }): SessionUser | null => {
		if (!ctx) return null
		const u = getDb()
			.select({
				id: users.id,
				username: users.username,
				displayName: users.displayName,
				bottomNav: users.bottomNav,
			})
			.from(users)
			.where(eq(users.id, ctx.userId))
			.get()
		return u
			? {
					...u,
					admin: ctx.admin,
					rights: ctx.rights,
					canOpenMap: canOpenMap(getDb(), ctx),
				}
			: null
	}),

	/** Account page: change the caller's own display name. */
	updateDisplayName: procedure(
		{ input: type({ displayName: 'string <= 200' }) },
		({ ctx, data }) => ({
			displayName: updateDisplayName(getDb(), ctx.userId, data.displayName),
		}),
	),

	/** Account page: what the caller's phone shows in the bottom bar. */
	updateBottomNav: procedure(
		{ input: type({ bottomNav: type.enumerated(...BOTTOM_NAVS) }) },
		({ ctx, data }) => ({
			bottomNav: updateBottomNav(getDb(), ctx.userId, data.bottomNav),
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
