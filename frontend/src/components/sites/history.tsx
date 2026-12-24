// "Verlauf": the article's versions, what each changed, and restoring one.
import { useQuery } from '@tanstack/solid-query'
import { formatDateTime } from 'shared/src/format'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail, SiteRevisionRow } from 'shared/src/sites/types'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Modal } from '~/components/ui/modal'
import { QueryStatus } from '~/components/ui/query-status'
import { rpc } from '~/lib/rpc'
import { actionErrorText } from '~/lib/run-action'
import { collapseDiff, diffLines } from '~/lib/sites/line-diff'
import { siteRevisionsQuery } from '~/lib/sites/queries'
import { useSiteWrite } from './use-site-write'

export function HistoryDialog(props: { site: SiteDetail; open: boolean; onClose: () => void }) {
	return (
		<Modal
			open={props.open}
			onClose={props.onClose}
			title={m.site_history()}
			class="history-dialog"
		>
			<Show when={props.open}>
				<Revisions site={props.site} onRestored={props.onClose} />
			</Show>
		</Modal>
	)
}

function Revisions(props: { site: SiteDetail; onRestored: () => void }) {
	const q = useQuery(() => siteRevisionsQuery(props.site.id))
	// Which versions are unfolded, by id: a reload keeps them open. Starts with the newest.
	const [toggled, setToggled] = createSignal<Record<string, boolean>>({})
	return (
		<>
			<QueryStatus
				pending={q.isPending}
				error={q.isError ? actionErrorText(q.error) : undefined}
				empty={q.data?.length === 0 ? m.site_history_empty() : undefined}
			/>
			<ol class="stack gap-2">
				<For each={q.data}>
					{(r, i) => (
						<Revision
							site={props.site}
							revision={r}
							previous={q.data?.[i() + 1]}
							open={toggled()[r.id] ?? i() === 0}
							onToggle={(open) => setToggled((t) => ({ ...t, [r.id]: open }))}
							onRestored={props.onRestored}
						/>
					)}
				</For>
			</ol>
		</>
	)
}

function Revision(props: {
	site: SiteDetail
	revision: SiteRevisionRow
	previous?: SiteRevisionRow
	open: boolean
	onToggle: (open: boolean) => void
	onRestored: () => void
}) {
	const { write } = useSiteWrite()
	// Diffed only once opened.
	const chunks = createMemo(() =>
		props.open
			? collapseDiff(diffLines(props.previous?.article ?? '', props.revision.article))
			: [],
	)
	const when = () => formatDateTime(props.revision.createdAt)
	return (
		<li class="revision">
			<details open={props.open} onToggle={(e) => props.onToggle(e.currentTarget.open)}>
				<summary class="revision-summary focus-ring">
					<span class="medium">{when()}</span>
					<span class="muted">
						{' '}
						· {props.revision.author ?? m.history_unknown_actor()}
					</span>
					<Show when={props.revision.article === props.site.article}>
						<span class="fine-print"> · {m.site_history_current()}</span>
					</Show>
				</summary>
				<div class="stack gap-2 revision-body">
					<div class="diff">
						<For each={chunks()} fallback={<p class="hint">{m.site_history_same()}</p>}>
							{(line) =>
								line.type === 'skip' ? (
									<p class="diff-skip">
										{m.site_history_skipped({ count: line.count })}
									</p>
								) : (
									<p class={`diff-line diff-${line.type}`}>
										<span class="diff-mark" aria-hidden="true">
											{line.type === 'add'
												? '+'
												: line.type === 'remove'
													? '−'
													: ''}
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
					<Show when={props.revision.article !== props.site.article}>
						<ConfirmButton
							label={m.site_history_restore()}
							ariaLabel={m.site_history_restore_label({ date: when() })}
							question={m.site_history_restore_question({ date: when() })}
							confirmLabel={m.site_history_restore()}
							onConfirm={() =>
								write(
									() =>
										rpc.sites.restoreRevision({
											id: props.site.id,
											version: props.site.version,
											revisionId: props.revision.id,
										}),
									{
										success: m.site_history_restored(),
										done: () => props.onRestored(),
									},
								)
							}
						/>
					</Show>
				</div>
			</details>
		</li>
	)
}
