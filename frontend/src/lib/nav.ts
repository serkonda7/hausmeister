// Main navigation (src/components/app-shell.tsx): the sidebar on wide screens
// and the menu drawer on phones show these groups; the phone's bottom bar
// shows tabBarFor. Entries hide without the right they need (pages guard
// themselves).

import type { SessionUser } from 'backend/src/auth/rpc'
import type { BottomNav } from 'shared/src/bottom-nav'
import { m } from 'shared/src/paraglide/messages'
import { type Action, can } from 'shared/src/roles/rights'
import type { IconName } from '~/components/ui/icons'
import { ADMIN_SECTIONS } from './admin-sections'

type Allowed = {
	needs?: Action
	/** The map itself: also for a single shared site. */
	needsMap?: true
}

export type NavEntry = Allowed & {
	to: string
	label: () => string
	icon: IconName
	/** Quick-add shortcut shown next to the entry. */
	add?: Allowed & { to: string; label: () => string }
}

export type NavGroup = { id: string; label: () => string; entries: readonly NavEntry[] }

export const NAV_HOME: NavEntry = { to: '/', label: m.nav_home, icon: 'home' }

const ITEMS: NavEntry = {
	to: '/items',
	label: m.nav_items,
	icon: 'package',
	add: { to: '/items/new', label: m.nav_add_item, needs: 'items.write' },
}
const LOCATIONS: NavEntry = {
	to: '/locations',
	label: m.nav_locations,
	icon: 'map-pin',
	add: { to: '/locations?create=true', label: m.locations_new_top, needs: 'items.write' },
}
const SCAN: NavEntry = { to: '/scan', label: m.nav_scan, icon: 'scan' }

const MAP: NavEntry = {
	to: '/map',
	label: m.nav_map,
	icon: 'map',
	needsMap: true,
	add: { to: '/map/new', label: m.nav_map_add, needs: 'map.write' },
}
const SITES: NavEntry = { to: '/sites', label: m.nav_sites, icon: 'list', needsMap: true }
const BIBLIOGRAPHY: NavEntry = {
	to: '/bibliography',
	label: m.nav_bibliography,
	icon: 'book',
	needsMap: true,
}

const PRIMARY_INVENTORY = [ITEMS, LOCATIONS, SCAN]
const EXPLORE = [MAP, SITES, BIBLIOGRAPHY]

const NAV_GROUPS: readonly NavGroup[] = [
	{
		id: 'inventory',
		label: m.nav_group_inventory,
		entries: [
			...PRIMARY_INVENTORY,
			{ to: '/maintenance', label: m.maintenance_title, icon: 'tool', needs: 'items.write' },
			{ to: '/labels', label: m.nav_labels, icon: 'qrcode', needs: 'items.write' },
		],
	},
	{
		id: 'lending',
		label: m.nav_group_lending,
		entries: [
			{ to: '/loans', label: m.nav_loans, icon: 'arrows-exchange' },
			{ to: '/contacts', label: m.contacts_title, icon: 'address-book', needs: 'lending' },
		],
	},
	{
		id: 'explore',
		label: m.nav_group_explore,
		entries: EXPLORE,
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
				needs: s.needs,
				add:
					s.to === '/admin/types'
						? {
								to: '/admin/types/new',
								label: m.types_create,
								needs: 'types.create' as const,
							}
						: undefined,
			})),
	},
]

/** The part of the session user the navigation depends on. */
type NavUser = Pick<SessionUser, 'admin' | 'rights' | 'canOpenMap'>

function allowed(e: Allowed, user: NavUser): boolean {
	return (!e.needs || can(user, e.needs)) && (!e.needsMap || user.canOpenMap)
}

/** The groups and entries `user` may open; empty groups are dropped. */
export function navFor(user: NavUser): NavGroup[] {
	return NAV_GROUPS.map((g) => ({
		...g,
		entries: g.entries.filter((e) => allowed(e, user)),
	})).filter((g) => g.entries.length > 0)
}

const TAB_BARS: Record<BottomNav, readonly NavEntry[]> = {
	inventory: [NAV_HOME, ...PRIMARY_INVENTORY],
	explore: [NAV_HOME, ...EXPLORE],
}

/**
 * Bottom bar on phones (the last cell, "Menü", opens the drawer). Whoever lost
 * access to the map gets the inventory bar.
 */
export const tabBarFor = (user: SessionUser): readonly NavEntry[] =>
	TAB_BARS[user.canOpenMap ? user.bottomNav : 'inventory']

export const canAdd = (e: NavEntry, user: NavUser) => !!e.add && allowed(e.add, user)

/** Whether `pathname` is the entry's page or below it ("/" only matches itself). */
export function isActivePath(pathname: string, to: string): boolean {
	if (to === '/') return pathname === '/'
	return pathname === to || pathname.startsWith(`${to}/`)
}
