// The page for a site that does not exist or that the caller may not see.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'

export function SiteNotFound() {
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h1>{m.site_not_found_title()}</h1>
				</CardTitle>
				<CardDescription>{m.site_not_found_body()}</CardDescription>
			</CardHeader>
			<CardContent class="cluster">
				<Link to="/map" class={buttonVariants({ variant: 'default' })}>
					{m.site_not_found_to_map()}
				</Link>
				<Link to="/" class={buttonVariants({ variant: 'outline' })}>
					{m.nav_home()}
				</Link>
			</CardContent>
		</Card>
	)
}
