import type { JSX } from 'solid-js'

/** A page header whose title is the tabs to its sibling pages. Pass the page's action as children. */
export function TabsHeader(props: {
	/** The page's heading, for screen readers only. */
	title: string
	/** What the tabs choose between. */
	label: string
	/** One `Link` per page. */
	tabs: JSX.Element
	children?: JSX.Element
}) {
	return (
		<header class="page-header split tabs-header">
			<h1 class="sr-only">{props.title}</h1>
			<nav class="page-tabs" aria-label={props.label}>
				{props.tabs}
			</nav>
			{props.children}
		</header>
	)
}
