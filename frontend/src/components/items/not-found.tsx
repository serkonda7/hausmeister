// The friendly page for an item, location or site that does not exist or that the
// caller may not see; both look exactly the same.
import { Link, useLocation, useRouteContext } from '@tanstack/solid-router'
import { splitErrorCode } from 'shared/src/error-text'
import { m } from 'shared/src/paraglide/messages'
import { Show } from 'solid-js'
import { buttonVariants } from '~/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card'
import { areaFor } from '~/lib/area'
import { AREAS } from '~/lib/nav'

const TEXTS = {
	item: {
		title: m.item_not_found_title,
		body: m.item_not_found_body,
		to: '/items',
		back: m.item_not_found_to_list,
	},
	location: {
		title: m.locations_not_found_title,
		body: m.locations_not_found_body,
		to: '/locations',
		back: m.locations_not_found_to_list,
	},
	site: {
		title: m.site_not_found_title,
		body: m.site_not_found_body,
		to: '/map',
		back: m.site_not_found_to_map,
	},
} as const

export function NotFoundCard(props: { kind: keyof typeof TEXTS }) {
	const text = () => TEXTS[props.kind]
	const ctx = useRouteContext({ from: '/_authed' })
	const location = useLocation()
	const home = () => AREAS[areaFor(ctx().user, location().pathname)].home
	return (
		<Card>
			<CardHeader>
				{/* Easter egg: whoever looks for a site that is not there stands at the fence. */}
				<Show when={props.kind === 'site'}>
					<img src="/trespass-fence.svg" alt="" width={96} height={96} />
				</Show>
				<CardTitle>
					<h1>{text().title()}</h1>
				</CardTitle>
				<CardDescription>{text().body()}</CardDescription>
			</CardHeader>
			<CardContent class="cluster">
				<Link to={text().to} class={buttonVariants({ variant: 'default' })}>
					{text().back()}
				</Link>
				<Link to={home() as '/'} class={buttonVariants({ variant: 'outline' })}>
					{m.nav_home()}
				</Link>
			</CardContent>
		</Card>
	)
}

/** Loader helper: true for errors that mean "show the not-found page". */
export function isMissing(err: unknown, codes: readonly string[]): boolean {
	const { code } = splitErrorCode(err)
	return codes.includes(code) || code === 'INVALID_INPUT'
}
