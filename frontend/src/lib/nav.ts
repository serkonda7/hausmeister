// Main navigation (src/components/app-shell.tsx): the sidebar on wide screens
// and the menu drawer on phones show the groups of the current area
// (frontend/src/lib/area.ts); the phone's bottom bar shows its `tabs`. Entries
// hide without the right they need (pages guard themselves).

import type { SessionUser } from 'backend/src/auth/rpc'
import { m } from 'shared/src/paraglide/messages'
import { type Action, can } from 'shared/src/roles/rights'
import type { IconName } from '~/components/ui/icons'
import { ADMIN_SECTIONS } from './admin-sections'
import { type Area, isActivePath } from './area'

type Allowed = {
	needs?: Action
}

export type NavEntry = Allowed & {
	to: string
	label: () => string
	icon: IconName
	/** Only active on its own page, not on those below it. */
	exact?: boolean
	/** Takes the filters along from the other page that has them: the map and the list of entries. */
	sharesFilters?: true
	/** Quick-add shortcut shown next to the entry. */
	add?: Allowed & { to: string; label: () => string }
}

/** Without a label the entries always show; a group with one folds. */
export type NavGroup = { id: string; label?: () => string; entries: readonly NavEntry[] }

const HOME: NavEntry = { to: '/', label: m.nav_home, icon: 'home' }
const SPURNASE_HOME: NavEntry = { to: '/spurnase', label: m.nav_home, icon: 'home', exact: true }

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
	needs: 'map.read',
	sharesFilters: true,
	add: { to: '/map/new', label: m.nav_map_add, needs: 'map.write' },
}
const SITES: NavEntry = {
	to: '/sites',
	label: m.nav_sites,
	icon: 'list',
	needs: 'map.read',
	sharesFilters: true,
	add: { to: '/map/new', label: m.nav_map_add, needs: 'map.write' },
}
const BIBLIOGRAPHY: NavEntry = {
	to: '/bibliography',
	label: m.nav_bibliography,
	icon: 'book',
	needs: 'map.read',
}

const HAUSMEISTER_TABS = [HOME, ITEMS, LOCATIONS, SCAN]
const SPURNASE_TABS = [SPURNASE_HOME, MAP, SITES, BIBLIOGRAPHY]

const ADMIN: NavGroup = {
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
}

type AreaNav = {
	label: () => string
	/** Its start page. */
	home: string
	groups: readonly NavGroup[]
	/** Bottom bar on phones (the last cell, "Menü", opens the drawer). */
	tabs: readonly NavEntry[]
}

export const AREAS: Record<Area, AreaNav> = {
	hausmeister: {
		label: m.area_hausmeister,
		home: HOME.to,
		groups: [
			{ id: 'home', entries: [HOME] },
			{
				id: 'inventory',
				label: m.nav_group_inventory,
				entries: [
					ITEMS,
					LOCATIONS,
					SCAN,
					{
						to: '/maintenance',
						label: m.maintenance_title,
						icon: 'tool',
						needs: 'items.write',
					},
					{ to: '/labels', label: m.nav_labels, icon: 'qrcode', needs: 'items.write' },
				],
			},
			{
				id: 'lending',
				label: m.nav_group_lending,
				entries: [
					{ to: '/loans', label: m.nav_loans, icon: 'arrows-exchange' },
					{
						to: '/contacts',
						label: m.contacts_title,
						icon: 'address-book',
						needs: 'lending',
					},
				],
			},
			ADMIN,
		],
		tabs: HAUSMEISTER_TABS,
	},
	spurnase: {
		label: m.area_spurnase,
		home: SPURNASE_HOME.to,
		groups: [{ id: 'home', entries: SPURNASE_TABS }, ADMIN],
		tabs: SPURNASE_TABS,
	},
}

/** The part of the session user the navigation depends on. */
export type NavUser = Pick<SessionUser, 'admin' | 'rights'>

function allowed(e: Allowed, user: NavUser): boolean {
	return !e.needs || can(user, e.needs)
}

/** The area's groups and entries `user` may open; empty groups are dropped. */
export function navFor(user: NavUser, area: Area): NavGroup[] {
	return AREAS[area].groups
		.map((g) => ({
			...g,
			entries: g.entries.filter((e) => allowed(e, user)),
		}))
		.filter((g) => g.entries.length > 0)
}

export const canAdd = (e: NavEntry, user: NavUser) => !!e.add && allowed(e.add, user)

export const isActiveEntry = (pathname: string, e: NavEntry) =>
	e.exact ? pathname === e.to : isActivePath(pathname, e.to)

/** The search params a link to the entry gets on the page `at`. The entry's own page starts afresh. */
export function navSearch(e: NavEntry, at: { pathname: string; search: object }): object {
	const other = [MAP, SITES].some((x) => x !== e && x.to === at.pathname)
	if (!e.sharesFilters || !other) return {}
	const { site: _site, ...filters } = at.search as { site?: string }
	return filters
}
