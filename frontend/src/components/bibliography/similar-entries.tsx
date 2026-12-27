// Below a field of an entry's form: other entries that may be the same work. Only a
// hint, since editions and articles of one volume can look alike.
import { Link } from '@tanstack/solid-router'
import { citationText } from 'shared/src/bibliography/citation'
import type { EntryRow } from 'shared/src/bibliography/types'
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Pill } from '~/components/ui/pill'

const MAX_SHOWN = 3

export function SimilarEntries(props: {
	entries: readonly EntryRow[]
	/** Offers to take the entry instead of writing a new one. */
	onUse?: (id: string) => void
}) {
	return (
		// Always there, so that screen readers announce what appears in it.
		<div role="status" class={props.entries.length ? 'stack' : 'sr-only'}>
			<Show when={props.entries.length}>
				<Pill tone="warning" class="self-start">
					{m.bib_similar()}
				</Pill>
				<For each={props.entries.slice(0, MAX_SHOWN)}>
					{(entry) => (
						<div class="cluster">
							{/* In a new tab: the form keeps what was typed. */}
							<Link
								to="/bibliography/$entryId"
								params={{ entryId: entry.id }}
								target="_blank"
								class="link small break"
							>
								{citationText(entry)}
							</Link>
							<Show when={props.onUse}>
								{(use) => (
									<Button
										variant="secondary"
										size="sm"
										aria-label={m.bib_similar_use_label({ title: entry.title })}
										onClick={() => use()(entry.id)}
									>
										{m.bib_similar_use()}
									</Button>
								)}
							</Show>
						</div>
					)}
				</For>
				<Show when={props.entries.length > MAX_SHOWN}>
					<p class="hint">
						{m.bib_similar_more({ count: props.entries.length - MAX_SHOWN })}
					</p>
				</Show>
			</Show>
		</div>
	)
}
