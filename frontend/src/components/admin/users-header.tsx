// The header of the users section. Its tabs, the accounts and the roles they can have, are the title.
import { useQuery } from '@tanstack/solid-query'
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { JSX } from 'solid-js'
import { Pill } from '~/components/ui/pill'
import { adminRolesQuery } from '~/lib/admin-queries'

/** Pass the page's action as children. */
export function UsersHeader(props: { title: string; children: JSX.Element }) {
	const roles = useQuery(() => adminRolesQuery())
	// Every user has exactly one role, so the roles page needn't load the users.
	const userCount = () => roles.data?.reduce((sum, r) => sum + r.userCount, 0)
	return (
		<header class="page-header split users-header">
			<h1 class="sr-only">{props.title}</h1>
			<nav class="page-tabs" aria-label={m.roles_tabs()}>
				{/* exact: the roles page is below the users page. */}
				<Link to="/admin/users" activeOptions={{ exact: true }}>
					{m.admin_nav_users()} <Pill variant="neutral">{userCount()}</Pill>
				</Link>
				<Link to="/admin/users/roles">
					{m.roles_title()} <Pill variant="neutral">{roles.data?.length}</Pill>
				</Link>
			</nav>
			{props.children}
		</header>
	)
}
