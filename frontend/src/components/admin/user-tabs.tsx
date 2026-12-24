// Tabs of the users section: the accounts and the roles they can have.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'

export function UserTabs() {
	return (
		<nav class="page-tabs" aria-label={m.roles_tabs()}>
			{/* exact: the roles page is below the users page. */}
			<Link to="/admin/users" activeOptions={{ exact: true }}>
				{m.admin_nav_users()}
			</Link>
			<Link to="/admin/users/roles">{m.roles_title()}</Link>
		</nav>
	)
}
