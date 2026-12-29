import { type JSX, Show } from 'solid-js'

/** A part of the page with its heading, the number of hits and a link to all of them. */
export function Section(props: {
	id: string
	title: string
	/** Left out while it is not known yet. */
	count?: number
	more?: JSX.Element
	children: JSX.Element
}) {
	return (
		<section class="page-section" aria-labelledby={props.id}>
			<div class="cluster align-baseline">
				<h2 id={props.id} class="push-left section-title">
					{props.title}
					<Show when={props.count !== undefined}> ({props.count})</Show>
				</h2>
				{props.more}
			</div>
			{props.children}
		</section>
	)
}
