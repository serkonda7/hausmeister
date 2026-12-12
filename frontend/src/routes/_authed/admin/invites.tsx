import { createFileRoute, redirect } from '@tanstack/solid-router'
import { guardSection } from '~/lib/admin-sections'

export const Route = createFileRoute('/_authed/admin/invites')({
	beforeLoad: ({ context }) => {
		guardSection(context.user.role, '/admin/users')
		throw redirect({ to: '/admin/users', replace: true })
	},
})
