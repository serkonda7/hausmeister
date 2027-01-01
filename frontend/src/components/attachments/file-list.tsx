// List of an item's non-photo attachments of one kind (receipts, manuals,
// other files): open/download links, and for editors kind change, order and
// delete. Receipts only reach callers with `edit` (the server filters them).
//
//   <AttachmentFileList itemId={id} level={level} kind="manual" />
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz/levels'
import {
	ACCEPTED_MIMES,
	ATTACHMENT_KINDS,
	type AttachmentKind,
	fileUrl,
	isImageMime,
} from 'shared/src/attachments/rules'
import { formatDate } from 'shared/src/format'
import type { SniffedMime } from 'shared/src/mime-sniff'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Combobox } from '~/components/ui/combobox'
import { Icon } from '~/components/ui/icons'
import { cn } from '~/lib/cn'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { steadyData } from '~/lib/steady-data'
import { canEditAttachments, formatBytes, KIND_LABEL } from './format'
import { attachmentsQuery, attachmentsQueryKey } from './queries'

export function AttachmentFileList(props: {
	itemId: string
	level: Level
	kind: Exclude<AttachmentKind, 'photo'>
	/** Hide the "Noch keine Dateien" line (e.g. when a section header already says so). */
	hideEmpty?: boolean
	class?: string
}) {
	const qc = useQueryClient()
	const q = useQuery(() => attachmentsQuery(props.itemId))
	const data = steadyData(q)
	const files = createMemo(() => (data()?.attachments ?? []).filter((a) => a.kind === props.kind))
	const editable = () => canEditAttachments(data()?.level ?? props.level)
	const refresh = () => qc.invalidateQueries({ queryKey: attachmentsQueryKey(props.itemId) })

	async function move(index: number, delta: -1 | 1) {
		const ids = files().map((f) => f.id)
		const j = index + delta
		if (j < 0 || j >= ids.length) return
		;[ids[index], ids[j]] = [ids[j]!, ids[index]!]
		const r = await runAction(() =>
			rpc.attachments.reorder({ itemId: props.itemId, order: ids }),
		)
		if (r) qc.setQueryData(attachmentsQueryKey(props.itemId), r)
	}

	async function changeKind(attachmentId: string, kind: AttachmentKind) {
		const r = await runAction(() => rpc.attachments.setKind({ attachmentId, kind }), {
			success: m.attachments_kind_changed(),
		})
		await refresh()
		return r
	}

	async function remove(attachmentId: string) {
		if (
			await runAction(() => rpc.attachments.delete({ attachmentId }), {
				success: m.attachments_deleted(),
			})
		) {
			await refresh()
		}
	}

	return (
		<div class={cn('stack', props.class)} data-testid={`attachment-list-${props.kind}`}>
			<Show
				when={files().length > 0}
				fallback={
					<Show when={q.isSuccess && !props.hideEmpty}>
						<p class="hint">{m.attachments_files_empty()}</p>
					</Show>
				}
			>
				<ul class="stack">
					<For each={files()}>
						{(f, i) => {
							const name = () => f.originalName ?? m.attachments_unnamed()
							return (
								<li class="file-entry">
									<div class="row gap-3">
										<Show
											when={isImageMime(f.mime)}
											fallback={
												<span
													class="file-thumb file-thumb-badge"
													aria-hidden="true"
												>
													PDF
												</span>
											}
										>
											<img
												src={fileUrl(f.id, 'thumb')}
												alt=""
												loading="lazy"
												class="file-thumb"
											/>
										</Show>
										<div class="stack gap-0 grow">
											<a
												href={fileUrl(f.id)}
												target="_blank"
												rel="noopener"
												class="truncate medium link"
											>
												{name()}
											</a>
											<span class="fine-print">
												{formatBytes(f.bytes)} · {formatDate(f.createdAt)}
											</span>
										</div>
										<a
											href={`${fileUrl(f.id)}?download=1`}
											class="no-shrink fine-print hover-link"
										>
											{m.attachments_download()}
										</a>
									</div>
									<Show when={editable()}>
										<div class="cluster">
											<Combobox
												class="file-kind"
												ariaLabel={m.attachments_kind_label()}
												value={f.kind}
												options={ATTACHMENT_KINDS.filter((k) =>
													ACCEPTED_MIMES[k].includes(
														f.mime as SniffedMime,
													),
												).map((k) => ({
													value: k,
													label: KIND_LABEL[k](),
												}))}
												onChange={(k) =>
													k &&
													k !== f.kind &&
													changeKind(f.id, k as AttachmentKind)
												}
											/>
											<Button
												size="sm"
												variant="ghost"
												aria-label={m.attachments_move_earlier()}
												disabled={i() === 0}
												onClick={() => move(i(), -1)}
											>
												<Icon name="arrow-up" size={16} />
											</Button>
											<Button
												size="sm"
												variant="ghost"
												aria-label={m.attachments_move_later()}
												disabled={i() >= files().length - 1}
												onClick={() => move(i(), 1)}
											>
												<Icon name="arrow-down" size={16} />
											</Button>
											<ConfirmButton
												label={m.attachments_delete()}
												question={m.attachments_delete_question({
													name: name(),
												})}
												destructive
												variant="ghost"
												onConfirm={() => remove(f.id)}
											/>
										</div>
									</Show>
								</li>
							)
						}}
					</For>
				</ul>
			</Show>
		</div>
	)
}
