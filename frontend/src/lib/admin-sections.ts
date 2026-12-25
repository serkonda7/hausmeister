// Sections of the admin area (/admin). The sidebar's "Verwaltung" group and the
// admin layout show the entries a role may open (frontend/src/lib/nav.ts); each section
// route must still guard itself with `guardSection` (and its procedures
// with `needs`). Add new sections here.
import { notFound } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { type Action, type Caller, can } from 'shared/src/roles/rights'
import type { IconName } from '~/components/ui/icons'

export type AdminSection = {
	to: string
	label: () => string
	icon: IconName
	needs: Action
}

export const ADMIN_SECTIONS: readonly AdminSection[] = [
	{ to: '/admin/users', label: m.admin_nav_users, icon: 'user', needs: 'admin' },
	{ to: '/admin/types', label: m.admin_nav_types, icon: 'category', needs: 'types.create' },
	{ to: '/admin/tags', label: m.admin_nav_tags, icon: 'tags', needs: 'tags' },
	{ to: '/admin/status', label: m.admin_nav_status, icon: 'activity', needs: 'admin' },
]

/** The sections the user may open; without any, /admin does not exist for them. */
export const sectionsFor = (user: Caller) => ADMIN_SECTIONS.filter((s) => can(user, s.needs))

/**
 * For a section route's beforeLoad: throws notFound() unless the user's role
 * may open that section. Procedures enforce the same on their own.
 *   beforeLoad: ({ context }) => guardSection(context.user, "/admin/users"),
 */
export function guardSection(user: Caller, to: string) {
	const section = ADMIN_SECTIONS.find((s) => s.to === to)
	if (!section || !can(user, section.needs)) throw notFound()
}
