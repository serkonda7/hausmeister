// Who can be picked as an item's owner or as a grantee (owner and share
// pickers). Needs the right to share, lend or see household items. Whether a pick
// is allowed is still checked by the item service (assertOwnerAllowed, validateGrantPrincipal); this only lists candidates.
import { asc, eq, isNull } from 'drizzle-orm'
import { can } from '../authz/actions'
import { type AuthCtx, callerOf } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { roles, users } from '../db/schema'
import { ItemsError } from './errors'

export type PrincipalOptions = {
	/** Active users by display name. `canOwn`: the role allows owning and editing items; others get at most `use`. */
	users: { id: string; displayName: string; roleName: string; canOwn: boolean }[]
}

export function listPrincipals(db: AppDb, ctx: AuthCtx): PrincipalOptions {
	if (!can(ctx, 'people')) throw new ItemsError(403, 'ITEM_FORBIDDEN')
	const userRows = db
		.select({ id: users.id, displayName: users.displayName, role: roles })
		.from(users)
		.innerJoin(roles, eq(roles.id, users.role))
		.where(isNull(users.disabledAt))
		.orderBy(asc(users.displayName))
		.all()
	return {
		users: userRows.map(({ role, ...u }) => ({
			...u,
			roleName: role.name,
			canOwn: can(callerOf(role), 'items.write'),
		})),
	}
}
