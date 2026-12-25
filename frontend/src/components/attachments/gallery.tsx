// Photo gallery of an item: square thumbnails (cover first), tap for the full
// image with previous/next. Editors get "Als Titelbild", reorder and delete in
// the viewer. Reads attachmentsQuery(itemId); the server already filtered it.
//
//   <PhotoGallery itemId={id} level={level} />
//
// GalleryView is the grid and viewer alone, also used for location photos.
import { useQuery, useQueryClient } from '@tanstack/solid-query'
import type { Level } from 'backend/src/authz/levels'
import { fileUrl } from 'shared/src/attachments/rules'
import { m } from 'shared/src/paraglide/messages'
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js'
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
	const refresh = () => qc.invalidateQueries({ queryKey: attachmentsQueryKey(props.itemId) })

	async function move(i: number, delta: -1 | 1) {
		const ids = photos().map((p) => p.id)
		const j = i + delta
		;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
		const r = await runAction(() =>
			rpc.attachments.reorder({ itemId: props.itemId, order: ids }),
		)
		if (r) qc.setQueryData(attachmentsQueryKey(props.itemId), r)
		return !!r
	}

	async function cover(id: string) {
		const r = await runAction(() => rpc.attachments.setCover({ attachmentId: id }), {
			success: m.attachments_cover_set(),
		})
		if (r) qc.setQueryData(attachmentsQueryKey(props.itemId), r)
		return !!r
	}

	async function remove(id: string) {
		const r = await runAction(() => rpc.attachments.delete({ attachmentId: id }), {
			success: m.attachments_deleted(),
		})
		if (r) await refresh()
		return !!r
	}

	return (
		<GalleryView
			photos={photos()}
			loaded={q.isSuccess}
			url={fileUrl}
			alt={(n, total) => m.attachments_photo_alt({ n, total })}
			deleteQuestion={(p, title) =>
				m.attachments_delete_question({ name: p.originalName ?? title })
			}
			editable={canEditAttachments(q.data?.level ?? props.level)}
			coverOnly={props.coverOnly}
			empty={<p class="hint">{m.attachments_photos_empty()}</p>}
			onMove={move}
			onCover={cover}
			onDelete={remove}
		/>
	)
}

type GalleryPhoto = { id: string; originalName: string | null }

/** Grid and viewer of a list of photos (cover first). The actions answer whether they worked. */
export function GalleryView(props: {
	photos: GalleryPhoto[]
	/** False while loading: no empty state yet. */
	loaded: boolean
	url: (id: string, size?: 'thumb') => string
	alt: (n: number, total: number) => string
	deleteQuestion: (photo: GalleryPhoto, title: string) => string
	editable: boolean
	coverOnly?: boolean
	empty?: JSX.Element
	onMove: (index: number, delta: -1 | 1) => Promise<boolean>
	onCover: (id: string) => Promise<boolean>
	onDelete: (id: string) => Promise<boolean>
}) {
	const photos = () => props.photos
	const editable = () => props.editable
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

	async function move(delta: -1 | 1) {
		const i = open()
		if (i === null || i + delta < 0 || i + delta >= photos().length) return
		if (await props.onMove(i, delta)) setOpen(i + delta)
	}

	async function cover() {
		const p = current()
		if (p && (await props.onCover(p.id))) setOpen(0)
	}

	async function remove() {
		const p = current()
		if (!p) return
		const left = photos().length - 1
		const i = open() ?? 0
		if (await props.onDelete(p.id)) setOpen(left > 0 ? Math.min(i, left - 1) : null)
	}

	const title = () => m.attachments_photo_title({ n: (open() ?? 0) + 1, total: photos().length })

	return (
		<div class="stack" data-testid="photo-gallery">
			<Show
				when={photos().length > 0}
				fallback={<Show when={props.loaded}>{props.empty}</Show>}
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
										src={props.url(p.id, 'thumb')}
										alt={props.alt(i() + 1, photos().length)}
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
							<a href={props.url(p().id)} target="_blank" rel="noopener">
								<img
									src={props.url(p().id)}
									alt={props.alt((open() ?? 0) + 1, photos().length)}
								/>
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
										question={props.deleteQuestion(p(), title())}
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
