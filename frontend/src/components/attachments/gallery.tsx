// Photo gallery of an item: square thumbnails (cover first), tap for the full
// image with previous/next. Editors get "Als Titelbild", reorder and delete in
// the viewer. Reads attachmentsQuery(itemId); the server already filtered it.
//
//   <PhotoGallery itemId={id} level={level} />
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz/levels'
import { fileUrl } from 'shared/src/attachments/rules'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { ConfirmButton } from '~/components/confirm-dialog'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'
import { canEditAttachments } from './format'
import { attachmentsQuery, attachmentsQueryKey } from './queries'

/** Thumbnails shown before "Alle n Fotos anzeigen" (two rows on a phone). */
const GALLERY_PREVIEW = 6

export function PhotoGallery(props: { itemId: string; level: Level; coverOnly?: boolean }) {
	const qc = useQueryClient()
	const q = useQuery(() => attachmentsQuery(props.itemId))
	const photos = createMemo(() => (q.data?.attachments ?? []).filter((a) => a.kind === 'photo'))
	const editable = () => canEditAttachments(q.data?.level ?? props.level)
	const [open, setOpen] = createSignal<number | null>(null)
	const [all, setAll] = createSignal(false)
	// The viewer still pages through every photo; only the grid is shortened.
	const shown = createMemo(() =>
		props.coverOnly
			? photos().slice(0, 1)
			: all() || photos().length <= GALLERY_PREVIEW + 1
				? photos()
				: photos().slice(0, GALLERY_PREVIEW),
	)
	const current = () => {
		const i = open()
		return i === null ? undefined : photos()[i]
	}
	const refresh = () => qc.invalidateQueries({ queryKey: attachmentsQueryKey(props.itemId) })

	async function move(delta: -1 | 1) {
		const i = open()
		if (i === null) return
		const ids = photos().map((p) => p.id)
		const j = i + delta
		if (j < 0 || j >= ids.length) return
		;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
		const r = await runAction(() =>
			rpc.attachments.reorder({ itemId: props.itemId, order: ids }),
		)
		if (r) {
			qc.setQueryData(attachmentsQueryKey(props.itemId), r)
			setOpen(j)
		}
	}

	async function cover() {
		const p = current()
		if (!p) return
		const r = await runAction(() => rpc.attachments.setCover({ attachmentId: p.id }), {
			success: m.attachments_cover_set(),
		})
		if (r) {
			qc.setQueryData(attachmentsQueryKey(props.itemId), r)
			setOpen(0)
		}
	}

	async function remove() {
		const p = current()
		if (!p) return
		const r = await runAction(() => rpc.attachments.delete({ attachmentId: p.id }), {
			success: m.attachments_deleted(),
		})
		if (r) {
			const left = photos().length - 1
			setOpen(left > 0 ? Math.min(open() ?? 0, left - 1) : null)
			await refresh()
		}
	}

	const title = () => m.attachments_photo_title({ n: (open() ?? 0) + 1, total: photos().length })

	return (
		<div class="stack" data-testid="photo-gallery">
			<Show
				when={photos().length > 0}
				fallback={
					<Show when={q.isSuccess}>
						<p class="hint">{m.attachments_photos_empty()}</p>
					</Show>
				}
			>
				<ul
					classList={{ 'photo-grid': !props.coverOnly }}
					aria-label={m.attachments_photos()}
				>
					<For each={shown()}>
						{(p, i) => (
							<li class="relative">
								<button
									type="button"
									class="photo-tile focus-ring"
									classList={{ 'item-cover': props.coverOnly }}
									onClick={() => setOpen(i())}
								>
									<img
										src={fileUrl(p.id, 'thumb')}
										alt={m.attachments_photo_alt({
											n: i() + 1,
											total: photos().length,
										})}
										loading="lazy"
										decoding="async"
									/>
								</button>
								<Show when={i() === 0 && photos().length > 1}>
									<span class="photo-badge">
										{props.coverOnly
											? m.attachments_photo_title({
													n: 1,
													total: photos().length,
												})
											: m.attachments_cover()}
									</span>
								</Show>
							</li>
						)}
					</For>
				</ul>
				<Show when={!props.coverOnly && (photos().length > shown().length || all())}>
					<Show when={photos().length > GALLERY_PREVIEW + 1}>
						<Button
							variant="outline"
							size="sm"
							class="self-start"
							aria-expanded={all()}
							onClick={() => setAll(!all())}
						>
							{all()
								? m.attachments_show_fewer()
								: m.attachments_show_all({ total: photos().length })}
						</Button>
					</Show>
				</Show>
			</Show>

			<Modal
				open={open() !== null}
				onClose={() => setOpen(null)}
				title={title()}
				class="photo-viewer"
			>
				<Show when={current()}>
					{(p) => (
						<div class="stack gap-3">
							<a href={fileUrl(p().id)} target="_blank" rel="noopener">
								<img src={fileUrl(p().id)} alt={title()} />
							</a>
							<div class="split">
								<Button
									variant="outline"
									size="icon"
									aria-label={m.attachments_previous()}
									disabled={(open() ?? 0) === 0}
									onClick={() => setOpen((open() ?? 0) - 1)}
								>
									<Icon name="chevron-left" size={16} />
								</Button>
								<Button
									variant="outline"
									size="icon"
									aria-label={m.attachments_next()}
									disabled={(open() ?? 0) >= photos().length - 1}
									onClick={() => setOpen((open() ?? 0) + 1)}
								>
									<Icon name="chevron-right" size={16} />
								</Button>
							</div>
							<Show when={editable()}>
								<div class="cluster">
									<Show when={(open() ?? 0) > 0}>
										<Button size="sm" variant="outline" onClick={cover}>
											{m.attachments_set_cover()}
										</Button>
									</Show>
									<Button
										size="sm"
										variant="outline"
										disabled={(open() ?? 0) === 0}
										onClick={() => move(-1)}
									>
										{m.attachments_move_earlier()}
									</Button>
									<Button
										size="sm"
										variant="outline"
										disabled={(open() ?? 0) >= photos().length - 1}
										onClick={() => move(1)}
									>
										{m.attachments_move_later()}
									</Button>
									<ConfirmButton
										label={m.attachments_delete()}
										question={m.attachments_delete_question({
											name: p().originalName ?? title(),
										})}
										destructive
										variant="destructive"
										onConfirm={remove}
									/>
								</div>
							</Show>
						</div>
					)}
				</Show>
			</Modal>
		</div>
	)
}
