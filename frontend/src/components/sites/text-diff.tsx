// What changed between two texts, line by line.
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, Show } from 'solid-js'
import { collapseDiff, diffLines } from '~/lib/sites/line-diff'

export function TextDiff(props: { before: string; after: string }) {
	const chunks = createMemo(() => collapseDiff(diffLines(props.before, props.after)))
	return (
		<div class="diff">
			<For each={chunks()} fallback={<p class="hint">{m.site_history_same()}</p>}>
				{(line) =>
					line.type === 'skip' ? (
						<p class="diff-skip">{m.site_history_skipped({ count: line.count })}</p>
					) : (
						<p class={`diff-line diff-${line.type}`}>
							<span class="diff-mark" aria-hidden="true">
								{line.type === 'add' ? '+' : line.type === 'remove' ? '−' : ''}
							</span>
							<Show when={line.type !== 'same'}>
								<span class="sr-only">
									{line.type === 'add'
										? m.site_history_added()
										: m.site_history_removed()}
								</span>
							</Show>
							<span>{line.text}</span>
						</p>
					)
				}
			</For>
		</div>
	)
}
