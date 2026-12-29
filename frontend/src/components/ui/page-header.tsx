import { type JSX, Show } from 'solid-js'

/** Pass page actions as children. They wrap below the heading on narrow screens. */
export function PageHeader(props: {
	title: JSX.Element
	description?: string
	/** Who made it and when, under the description. */
	byline?: JSX.Element
	/** A quieter line under the description. */
	note?: string
	children?: JSX.Element
}) {
	return (
		<header class="page-header cluster">
			<div class="stack gap-1 page-heading">
				<h1 class="page-title break">{props.title}</h1>
				<Show when={props.description}>
					{(description) => <p class="hint">{description()}</p>}
				</Show>
				<Show when={props.byline}>{(byline) => <p class="small break">{byline()}</p>}</Show>
				<Show when={props.note}>{(note) => <p class="fine-print break">{note()}</p>}</Show>
			</div>
			{props.children}
		</header>
	)
}
