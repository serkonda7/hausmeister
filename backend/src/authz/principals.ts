// Who may own an item and who may receive a grant.
// Used by the items feature before it writes owner_kind/owner_id or item_grants.
import { eq } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import { type Item, type ItemGrant, roles, users } from '../db/schema'
import { can } from './actions'
import { callerOf } from './ctx'

export type OwnerInput = { ownerKind: Item['ownerKind']; ownerId?: string | null }
export type Owner =
	{ ownerKind: 'household'; ownerId: null } | { ownerKind: 'user'; ownerId: string }

export type PrincipalInput = Pick<ItemGrant, 'principalId'>

type PrincipalError =
	| 'OWNER_KIND_INVALID'
	| 'HOUSEHOLD_WITH_ID'
	| 'ID_REQUIRED'
	| 'USER_NOT_FOUND'
	| 'USER_DISABLED'
	| 'USER_MAY_NOT_OWN'

export type Checked<T> = { ok: true; value: T } | { ok: false; error: PrincipalError }

function checkUser(db: DbOrTx, id: string, mustOwn: boolean): PrincipalError | null {
	const u = db
		.select({ role: roles, disabledAt: users.disabledAt })
		.from(users)
		.innerJoin(roles, eq(roles.id, users.role))
		.where(eq(users.id, id))
		.get()
	if (!u) return 'USER_NOT_FOUND'
	if (u.disabledAt) return 'USER_DISABLED'
	if (mustOwn && !can(callerOf(u.role), 'items.write')) return 'USER_MAY_NOT_OWN'
	return null
}

/**
 * Validates a new owner: the household (no id), an existing active user
 * whose role may own items. Returns the normalized
 * owner. Whether the caller may assign it is the items feature's rule.
 */
export function validateOwner(db: DbOrTx, input: OwnerInput): Checked<Owner> {
	const id = input.ownerId ?? null
	switch (input.ownerKind) {
		case 'household':
			return id === null
				? { ok: true, value: { ownerKind: 'household', ownerId: null } }
				: { ok: false, error: 'HOUSEHOLD_WITH_ID' }
		case 'user': {
			if (!id) return { ok: false, error: 'ID_REQUIRED' }
			const err = checkUser(db, id, true)
			return err
				? { ok: false, error: err }
				: { ok: true, value: { ownerKind: input.ownerKind, ownerId: id } }
		}
		default:
			return { ok: false, error: 'OWNER_KIND_INVALID' }
	}
}

/**
 * Validates a grant principal: any existing active user. The effective level
 * is still capped by the role (`levelCeiling`).
 */
export function validateGrantPrincipal(db: DbOrTx, input: PrincipalInput): Checked<PrincipalInput> {
	if (!input.principalId) return { ok: false, error: 'ID_REQUIRED' }
	const err = checkUser(db, input.principalId, false)
	return err
		? { ok: false, error: err }
		: {
				ok: true,
				value: { principalId: input.principalId },
			}
}
