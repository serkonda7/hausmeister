// The frame of the pages that add something to the map: /map/new, /map/pin and /map/import.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { JSX } from 'solid-js'
import { PageHeader } from '~/components/ui/page-header'
import type { NewSiteSearch } from '~/lib/sites/list-search'

export function AddPage(props: {
	title: string
	/** The spot picked on the map; switching between entry and pin keeps it. */
	spot?: NewSiteSearch
	children: JSX.Element
}) {
	return (
		<div class="siteform stack gap-4">
			<PageHeader title={props.title} />
			{/* Tabs are no steps of the history: cancelling leads to the page before all of them. */}
			<nav class="page-tabs" aria-label={m.mapadd_tabs()}>
				<Link
					to="/map/new"
					replace
					search={props.spot ?? {}}
					activeOptions={{ includeSearch: false }}
				>
					{m.mapadd_entry()}
				</Link>
				<Link
					to="/map/pin"
					replace
					search={props.spot ?? {}}
					activeOptions={{ includeSearch: false }}
				>
					{m.mappin_kind()}
				</Link>
				<Link to="/map/import" replace>
					{m.mapadd_import()}
				</Link>
			</nav>
			{props.children}
		</div>
	)
}
