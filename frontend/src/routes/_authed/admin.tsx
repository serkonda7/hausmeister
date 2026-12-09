import { createFileRoute, Link, notFound, Outlet, useLocation } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { For } from 'solid-js'
import { ADMIN_AREA_ROLES, sectionsFor } from '~/lib/admin-sections'

// Admin area layout. Guests cannot open it; members see only the sections
// their role allows (see ~/lib/admin-sections.ts). Wide screens list the
// sections in the sidebar; phones also get them as tabs here.
// Each section route guards itself too, and its server functions check roles.
export const Route = createFileRoute('/_authed/admin')({
	beforeLoad: ({ context }) => {
		if (!ADMIN_AREA_ROLES.includes(context.user.role)) throw notFound()
	},
	head: () => ({ meta: [{ title: `${m.admin_nav_title()} · ${m.app_name()}` }] }),
	component: AdminLayout,
})

function AdminLayout() {
	const ctx = Route.useRouteContext()
	const location = useLocation()
	const sections = () => sectionsFor(ctx().user.role)
	const active = (to: string) => location().pathname.startsWith(to)
	return (
		<div class="stack gap-4">
			<h1 class="page-title">{m.admin_nav_title()}</h1>
			<nav aria-label={m.admin_nav_sections()} class="admin-tabs">
				<ul>
					<For each={sections()}>
						{(s) => (
							<li>
								<Link
									to={s.to as '/'}
									class="admin-tab"
									aria-current={active(s.to) ? 'page' : undefined}
								>
									{s.label()}
								</Link>
							</li>
						)}
					</For>
				</ul>
			</nav>
			<Outlet />
		</div>
	)
}
