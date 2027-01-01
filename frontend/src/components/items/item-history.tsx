// An item's history (newest first, paged), already redacted by the server.
import { useInfiniteQuery, useQuery } from '@tanstack/solid-query'
import { formatDateTime } from 'shared/src/format'
import type { FieldDefinition } from 'shared/src/item-types/fields'
import { flattenTree } from 'shared/src/item-types/tree'
import type { HistoryEntry, HistoryPage } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { itemTypesQuery } from '~/lib/item-types/queries'
import { formatHistoryEntry, groupFileRuns, type HistoryLine } from '~/lib/items/history-format'
import { historyActionLabel } from '~/lib/items/labels'
import { itemHistoryPagesQuery } from '~/lib/items/queries'
import { actionErrorText } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'

function HistoryLines(props: { e: HistoryEntry; lines: HistoryLine[] }) {
	return (
		<ul class="stack gap-half small">
			<For each={props.lines}>
				{(l: HistoryLine) => (
					<li class="break">
						<span class="muted">{l.label}: </span>
						<Show when={props.e.action !== 'item.created' && l.from !== ''}>
							<span>{l.from}</span>
							<span aria-hidden="true"> → </span>
							<span class="sr-only"> {m.item_history_to()} </span>
						</Show>
						<span class="medium">{l.to}</span>
					</li>
				)}
			</For>
		</ul>
	)
}

export function ItemHistory(props: { itemId: string; fields: readonly FieldDefinition[] }) {
	const q = useInfiniteQuery(() => itemHistoryPagesQuery(props.itemId))
	const history = steadyData(q)
	const types = useQuery(() => itemTypesQuery())
	const typeTree = steadyData(types)
	const typeNames = createMemo(
		() => new Map(flattenTree(typeTree() ?? []).map((t) => [t.id, t.name])),
	)
	const entries = createMemo(() => {
		const pages = history()?.pages ?? []
		const names: HistoryPage['names'] = { users: {}, items: {}, locations: {} }
		for (const p of pages)
			for (const k of Object.keys(names) as (keyof HistoryPage['names'])[])
				Object.assign(names[k], p.names[k])
		const list = pages
			.flatMap((p) => p.entries)
			.map((e) => ({
				e,
				f: formatHistoryEntry(e, {
					names,
					fields: props.fields,
					typeName: (id) => typeNames().get(id),
				}),
			}))
		return groupFileRuns(list)
	})
	return (
		<div class="stack gap-3">
			<Show when={q.isError}>
				<p role="alert" class="error-text">
					{actionErrorText(q.error)}
				</p>
			</Show>
			<Show when={q.isSuccess && entries().length === 0}>
				<p class="hint">{m.item_history_empty()}</p>
			</Show>
			<ol class="stack gap-3" aria-label={m.item_history()}>
				<For each={entries()}>
					{({ e, f }) => (
						<li class="history-entry">
							<div class="cluster align-baseline small">
								<span class="medium">{historyActionLabel(e.action)}</span>
								<Show when={f.summary}>
									<span class="break-all">{f.summary}</span>
								</Show>
							</div>
							<div class="fine-print">
								<time datetime={new Date(e.at).toISOString()}>
									{formatDateTime(e.at)}
								</time>
								{' · '}
								{e.actor?.name ?? m.history_unknown_actor()}
							</div>
							<Show when={f.lines.length}>
								<Show
									when={f.collapsed}
									fallback={<HistoryLines e={e} lines={f.lines} />}
								>
									<details class="small">
										<summary class="history-summary">
											{f.detailsLabel ??
												m.item_history_initial_values({
													count: f.lines.length,
												})}
										</summary>
										<HistoryLines e={e} lines={f.lines} />
									</details>
								</Show>
							</Show>
						</li>
					)}
				</For>
			</ol>
			<Show when={q.hasNextPage}>
				<Button
					variant="outline"
					class="self-start"
					disabled={q.isFetchingNextPage}
					onClick={() => void q.fetchNextPage()}
				>
					{m.item_history_more()}
				</Button>
			</Show>
		</div>
	)
}
