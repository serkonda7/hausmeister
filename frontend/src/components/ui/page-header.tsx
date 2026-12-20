import { type JSX, Show } from 'solid-js'

/** Pass page actions as children. They wrap below the heading on narrow screens. */
export function PageHeader(props: {
	title: JSX.Element
	description?: string
	children?: JSX.Element
}) {
	return (
		<header class="page-header cluster">
			<div class="stack gap-1 page-heading">
				<h1 class="page-title break">{props.title}</h1>
				<Show when={props.description}>
					{(description) => <p class="hint">{description()}</p>}
				</Show>
			</div>
			{props.children}
		</header>
	)
}
