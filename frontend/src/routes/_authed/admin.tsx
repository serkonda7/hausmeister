import { useQuery } from '@tanstack/solid-query'
import {
	createFileRoute,
	Link,
	notFound,
	Outlet,
	useLocation,
	useMatch,
} from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { BreadcrumbItem, Breadcrumbs } from '~/components/ui/breadcrumbs'
import { ADMIN_AREA_ROLES, sectionsFor } from '~/lib/admin-sections'
import { itemTypeQuery } from '~/lib/item-types/queries'

// Admin area layout. Guests cannot open it; members see only the sections
// their role allows (see ~/lib/admin-sections.ts). Wide screens list the
// sections in the sidebar; phones also get them as tabs here.
// Each section route guards itself too, and its procedures check roles.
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
			<AdminBreadcrumbs />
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

function AdminBreadcrumbs() {
	const newType = useMatch({ from: '/_authed/admin/types/new', shouldThrow: false })
	const editType = useMatch({ from: '/_authed/admin/types/$typeId', shouldThrow: false })
	const typeId = () => editType()?.params.typeId
	const type = useQuery(() => ({ ...itemTypeQuery(typeId() ?? ''), enabled: !!typeId() }))
	const current = () => (newType() ? m.types_new_title() : typeId() ? type.data?.name : undefined)
	return (
		<Show when={current()}>
			{(name) => (
				<Breadcrumbs class="small">
					<BreadcrumbItem first>
						<Link to="/admin/types" class="link">
							{m.types_title()}
						</Link>
					</BreadcrumbItem>
					<BreadcrumbItem current>{name()}</BreadcrumbItem>
				</Breadcrumbs>
			)}
		</Show>
	)
}
