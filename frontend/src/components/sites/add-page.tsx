// The frame of the pages that add something to the map: /map/new, /map/pin and /map/import.
import { Link } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { JSX } from 'solid-js'
import { TabsHeader } from '~/components/ui/tabs-header'
import type { NewSiteSearch } from '~/lib/sites/list-search'

export function AddPage(props: {
	title: string
	/** The spot picked on the map; switching between entry and pin keeps it. */
	spot?: NewSiteSearch
	children: JSX.Element
}) {
	return (
		<div class="siteform stack gap-4">
			<TabsHeader
				title={props.title}
				label={m.mapadd_tabs()}
				tabs={
					// No steps of the history: cancelling leads to the page before all of them.
					<>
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
							{m.mapadd_pin()}
						</Link>
						<Link to="/map/import" replace>
							{m.mapadd_import()}
						</Link>
					</>
				}
			/>
			{props.children}
		</div>
	)
}
