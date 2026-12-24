// The authorization context every procedure and route works with.
// Built per request by authCtxFromRequest() (backend/src/auth/context.ts) from the user's role.
import { ADMIN_RIGHTS, ADMIN_ROLE_ID, type Caller, type Rights } from 'shared/src/roles/rights'

/** `admin`: the fixed role with every right. What `rights` allow: `can` (shared/src/roles/rights.ts). */
export type AuthCtx = Caller & { userId: string }

/** What a stored role grants. The admin role has every right, whatever its row says. */
export const callerOf = (role: Rights & { id: string }): Caller =>
	role.id === ADMIN_ROLE_ID
		? { admin: true, rights: ADMIN_RIGHTS }
		: {
				admin: false,
				rights: {
					items: role.items,
					map: role.map,
					types: role.types,
					lending: role.lending,
					tags: role.tags,
					links: role.links,
				},
			}
