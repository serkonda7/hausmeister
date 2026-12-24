// The authorization context every procedure and route works with.
// Built per request by authCtxFromRequest() (backend/src/auth/context.ts).
export type Role = 'admin' | 'member' | 'guest'
/**
 * The right to the map (sites, visits and trips), set per user by an admin.
 * `none` still shows single sites shared with the user (site_grants).
 */
export type MapAccess = 'none' | 'read' | 'write'
/** `mapAccess` is the effective right (see `effectiveMapAccess`). */
export type AuthCtx = { userId: string; role: Role; mapAccess: MapAccess }

/** Admins always write, whatever is stored for them. */
export const effectiveMapAccess = (role: Role, stored: MapAccess): MapAccess =>
	role === 'admin' ? 'write' : stored

/** For new accounts and after a role change, unless an admin picks another one. */
export const defaultMapAccess = (role: Role): MapAccess => (role === 'guest' ? 'none' : 'write')
