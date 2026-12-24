// Main navigation (src/components/app-shell.tsx): the sidebar on wide screens
// and the menu drawer on phones show these groups; the phone's bottom bar
// shows TAB_BAR. Entries hide for roles not listed and without the map right they
// need (pages guard themselves).

import type { SessionUser } from 'backend/src/auth/rpc'
import type { Role } from 'backend/src/authz/ctx'
import { m } from 'shared/src/paraglide/messages'
import type { IconName } from '~/components/ui/icons'
import { ADMIN_SECTIONS } from './admin-sections'

type Allowed = {
	roles?: readonly Role[]
	/** Needs the map: anything on it (`open`), all of it (`read`), or changing it (`write`). */
	map?: 'open' | 'read' | 'write'
}

export type NavEntry = Allowed & {
	to: string
	label: () => string
	icon: IconName
	/** Quick-add shortcut shown next to the entry. */
	add?: Allowed & { to: string; label: () => string }
}

export type NavGroup = { id: string; label: () => string; entries: readonly NavEntry[] }

const WRITERS: readonly Role[] = ['admin', 'member']

export const NAV_HOME: NavEntry = { to: '/', label: m.nav_home, icon: 'home' }

const ITEMS: NavEntry = {
	to: '/items',
	label: m.nav_items,
	icon: 'package',
	add: { to: '/items/new', label: m.nav_add_item, roles: WRITERS },
}
const LOCATIONS: NavEntry = {
	to: '/locations',
	label: m.nav_locations,
	icon: 'map-pin',
	add: { to: '/locations?create=true', label: m.locations_new_top, roles: WRITERS },
}
const SCAN: NavEntry = { to: '/scan', label: m.nav_scan, icon: 'scan' }

const PRIMARY_INVENTORY = [ITEMS, LOCATIONS, SCAN]

const NAV_GROUPS: readonly NavGroup[] = [
	{
		id: 'inventory',
		label: m.nav_group_inventory,
		entries: [
			...PRIMARY_INVENTORY,
			{ to: '/labels', label: m.nav_labels, icon: 'qrcode', roles: WRITERS },
		],
	},
	{
		id: 'lending',
		label: m.nav_group_lending,
		entries: [
			{ to: '/loans', label: m.nav_loans, icon: 'arrows-exchange' },
			{ to: '/contacts', label: m.contacts_title, icon: 'address-book', roles: WRITERS },
		],
	},
	{
		id: 'explore',
		label: m.nav_group_explore,
		entries: [
			{
				to: '/map',
				label: m.nav_map,
				icon: 'map',
				map: 'open',
				add: { to: '/map/new', label: m.nav_map_add, map: 'write' },
			},
			{ to: '/trips', label: m.nav_trips, icon: 'route', map: 'read' },
		],
	},
	{
		id: 'admin',
		label: m.admin_nav_title,
		entries: [...ADMIN_SECTIONS]
			.sort((a, b) => Number(a.to === '/admin/users') - Number(b.to === '/admin/users'))
			.map((s) => ({
				to: s.to,
				label: s.label,
				icon: s.icon,
				roles: s.roles,
				add:
					s.to === '/admin/types'
						? { to: '/admin/types/new', label: m.types_create, roles: WRITERS }
						: undefined,
			})),
	},
]

/** Bottom bar on phones (the last cell, "Menü", opens the drawer). */
export const TAB_BAR: readonly NavEntry[] = [NAV_HOME, ...PRIMARY_INVENTORY]

/** The part of the session user the navigation depends on. */
type NavUser = Pick<SessionUser, 'role' | 'mapAccess' | 'canOpenMap'>

function allowed(e: Allowed, user: NavUser): boolean {
	if (e.roles && !e.roles.includes(user.role)) return false
	if (e.map === 'open') return user.canOpenMap
	if (e.map === 'read') return user.mapAccess !== 'none'
	return e.map !== 'write' || user.mapAccess === 'write'
}

/** The groups and entries `user` may open; empty groups are dropped. */
export function navFor(user: NavUser): NavGroup[] {
	return NAV_GROUPS.map((g) => ({
		...g,
		entries: g.entries.filter((e) => allowed(e, user)),
	})).filter((g) => g.entries.length > 0)
}

export const canAdd = (e: NavEntry, user: NavUser) => !!e.add && allowed(e.add, user)

/** Whether `pathname` is the entry's page or below it ("/" only matches itself). */
export function isActivePath(pathname: string, to: string): boolean {
	if (to === '/') return pathname === '/'
	return pathname === to || pathname.startsWith(`${to}/`)
}
