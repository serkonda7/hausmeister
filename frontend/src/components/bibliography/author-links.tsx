// The authors of an entry, each a link to the bibliography with only their works.
import { Link } from '@tanstack/solid-router'
import { For, Show } from 'solid-js'
import { authorsOf } from '~/lib/bibliography/entry-list'

type FollowProps = {
	/** Handles a plain click in place of the link; opening it in a new tab still works. */
	onFollow?: (author: string) => void
}

export function AuthorLinks(
	props: {
		author: string | null
		/** Looks like the text around it until hovered. */
		plain?: boolean
	} & FollowProps,
) {
	const follow = (event: MouseEvent, name: string) => {
		if (!props.onFollow) return
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		props.onFollow(name)
	}
	return (
		<For each={authorsOf(props.author)}>
			{(name, index) => (
				<>
					{index() ? '; ' : ''}
					<Link
						to="/bibliography"
						search={{ author: [name] }}
						class={props.plain ? 'hover-link' : 'link'}
						onClick={(event) => follow(event, name)}
					>
						{name}
					</Link>
				</>
			)}
		</For>
	)
}

/** The authors, then the other details that are known. */
export function EntryByline(
	props: { author: string | null; details: (string | null)[] } & FollowProps,
) {
	const details = () => props.details.filter(Boolean).join(' · ')
	return (
		<>
			<AuthorLinks author={props.author} onFollow={props.onFollow} />
			<Show when={props.author && details()}> · </Show>
			{details()}
		</>
	)
}
