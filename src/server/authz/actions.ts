// App-level actions: what a role may do outside of one item.
// "Edit or delete item types" depends on item data and lives in the item-types
// module, not here.
import type { AuthCtx, Role } from './ctx'

export const APP_ACTIONS = {
	/** Invite users, change roles, disable users. */
	'users.manage': ['admin'],
	'groups.manage': ['admin'],
	'itemTypes.create': ['admin', 'member'],
	'locations.create': ['admin', 'member'],
	'items.create': ['admin', 'member'],
} as const satisfies Record<string, readonly Role[]>

export type AppAction = keyof typeof APP_ACTIONS

export function can(ctx: AuthCtx, action: AppAction): boolean {
	return (APP_ACTIONS[action] as readonly Role[]).includes(ctx.role)
}
