// App-level actions: what a role may do outside of one item.
// The rules for item types depend on item data and live in the item-types module;
// admin-only procedures say so with `roles`.
import type { AuthCtx, Role } from './ctx'

const APP_ACTIONS = {
	'locations.create': ['admin', 'member'],
	'items.create': ['admin', 'member'],
} as const satisfies Record<string, readonly Role[]>

export function can(ctx: AuthCtx, action: keyof typeof APP_ACTIONS): boolean {
	return (APP_ACTIONS[action] as readonly Role[]).includes(ctx.role)
}
