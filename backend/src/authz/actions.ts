// What a role allows outside of one item or site. The rules are shared with the UI (shared/src/roles/rights.ts).
// The rules for item types also depend on item data and live in the item-types module.
import { type Action, can } from 'shared/src/roles/rights'
import { HttpError } from '../http/errors'
import type { AuthCtx } from './ctx'

export { type Action, can }

/** Throws HttpError(403) unless ctx may do it. */
export function requireCan(ctx: AuthCtx, action: Action): void {
	if (!can(ctx, action)) throw new HttpError(403, 'Forbidden')
}
