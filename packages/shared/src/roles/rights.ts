// What a role may do. Admins define roles under Verwaltung → Benutzer → Rollen; every user has exactly one.
// Pure rules, used by both sides: the server enforces them (backend/src/authz), the UI only hides what would be refused.

/**
 * Household items and the map.
 *  - none: only what is shared with the user
 *  - read: everything the household shares, view only
 *  - write: also add and edit
 */
export const ACCESS = ['none', 'read', 'write'] as const
export type Access = (typeof ACCESS)[number]

/** Item types: read them only, add and edit one's own, or edit all. */
export const TYPE_ACCESS = ['none', 'own', 'all'] as const
export type TypeAccess = (typeof TYPE_ACCESS)[number]

export type Rights = {
	/** Items with their places. Only `write` may own items; the others get at most `use` from a share. */
	items: Access
	/** Sites, visits and trips. */
	map: Access
	types: TypeAccess
	/** Lend to other people; the contacts. */
	lending: boolean
	/** Rename, merge and delete tags. */
	tags: boolean
	/** Create public links to what the user manages. */
	links: boolean
}

/** The fixed role: it has every right, sees every item and manages users, and can't be changed or deleted. */
export const ADMIN_ROLE_ID = 'admin'

export const ADMIN_RIGHTS: Rights = {
	items: 'write',
	map: 'write',
	types: 'all',
	lending: true,
	tags: true,
	links: true,
}

export type Caller = { admin: boolean; rights: Rights }

const RULES = {
	/** Users, roles, invites and the server status. */
	admin: (c) => c.admin,
	'items.read': (c) => c.rights.items !== 'none',
	/** Add items, own them, and shape the places they are in. */
	'items.write': (c) => c.rights.items === 'write',
	'map.read': (c) => c.rights.map !== 'none',
	'map.write': (c) => c.rights.map === 'write',
	'types.create': (c) => c.rights.types !== 'none',
	lending: (c) => c.rights.lending,
	tags: (c) => c.rights.tags,
	links: (c) => c.rights.links,
	/** The names of all users, to share with them, lend to them or name them in a field. */
	people: (c) => c.rights.items !== 'none' || c.rights.map === 'write' || c.rights.lending,
} as const satisfies Record<string, (c: Caller) => boolean>

export type Action = keyof typeof RULES

export const can = (caller: Caller, action: Action): boolean => RULES[action](caller)
