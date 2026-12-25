// Pictures on the public page of a link: cover or then/now comparison, a grid, and a viewer.
// Read-only and without any call that needs a session.
import { m } from 'shared/src/paraglide/messages'
import { sharedPhotoUrl } from 'shared/src/shares/constants'
import { groupPhotos } from 'shared/src/sites/photo-groups'
import type { SitePhotoRow } from 'shared/src/sites/types'
import { createSignal, Show } from 'solid-js'
import { CompareSlider } from '~/components/sites/compare-slider'
import { PhotoGrid } from '~/components/sites/photo-grid'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { Modal } from '~/components/ui/modal'

/** Item photos only have an id. */
export type SharedPhoto = { id: string } & Partial<Omit<SitePhotoRow, 'id'>>

export function SharedPhotos(props: { token: string; name: string; photos: SharedPhoto[] }) {
	const [open, setOpen] = createSignal<number>()
	const total = () => props.photos.length
	/** The order of the grid, in which the viewer pages. Item photos have no groups. */
	const shown = () => groupPhotos(props.photos).flatMap((g) => g.photos)
	const alt = (i: number) =>
		shown()[i]?.caption ?? m.attachments_photo_alt({ n: i + 1, total: total() })
	const text = (p: SharedPhoto) => [p.caption, p.credit, p.dated].filter(Boolean).join(' · ')
	const side = (role: 'then' | 'now') => {
		const p = props.photos.find((x) => x.compare === role)
		return p && { id: p.id, dated: p.dated ?? null }
	}
	const pair = () => {
		const then = side('then')
		const now = side('now')
		return then && now ? { then, now } : undefined
	}
	const current = () => {
		const i = open()
		return i === undefined ? undefined : shown()[i]
	}

	return (
		<Show when={total()}>
			<section class="stack gap-3" aria-label={m.attachments_photos()}>
				<Show
					when={pair()}
					fallback={
						<figure class="site-cover">
							<button type="button" class="focus-ring" onClick={() => setOpen(0)}>
								<img
									src={sharedPhotoUrl(props.token, props.photos[0]!.id)}
									alt={alt(0)}
								/>
							</button>
							<Show when={text(props.photos[0]!)}>
								{(t) => <figcaption class="fine-print break">{t()}</figcaption>}
							</Show>
						</figure>
					}
				>
					{(p) => (
						<CompareSlider
							then={p().then}
							now={p().now}
							name={props.name}
							photoUrl={(id) => sharedPhotoUrl(props.token, id)}
						/>
					)}
				</Show>
				<Show when={total() > 1 || props.photos.some((p) => p.group)}>
					<PhotoGrid photos={props.photos}>
						{(p) => (
							<button
								type="button"
								class="photo-tile focus-ring"
								onClick={() => setOpen(shown().indexOf(p))}
							>
								<img
									src={sharedPhotoUrl(props.token, p.id, 'thumb')}
									alt={alt(shown().indexOf(p))}
									loading="lazy"
									decoding="async"
								/>
							</button>
						)}
					</PhotoGrid>
				</Show>
				<Modal
					open={!!current()}
					onClose={() => setOpen(undefined)}
					title={m.attachments_photo_title({ n: (open() ?? 0) + 1, total: total() })}
					class="photo-viewer"
				>
					<Show when={current()}>
						{(p) => (
							<div class="stack gap-3">
								<a
									href={sharedPhotoUrl(props.token, p().id)}
									target="_blank"
									rel="noopener"
								>
									<img
										src={sharedPhotoUrl(props.token, p().id)}
										alt={alt(open() ?? 0)}
									/>
								</a>
								<Show when={text(p())}>
									{(t) => <p class="fine-print break">{t()}</p>}
								</Show>
								<Show when={total() > 1}>
									<div class="split">
										<Button
											variant="outline"
											size="icon"
											aria-label={m.attachments_previous()}
											disabled={open() === 0}
											onClick={() => setOpen((open() ?? 0) - 1)}
										>
											<Icon name="chevron-left" size={16} />
										</Button>
										<Button
											variant="outline"
											size="icon"
											aria-label={m.attachments_next()}
											disabled={(open() ?? 0) >= total() - 1}
											onClick={() => setOpen((open() ?? 0) + 1)}
										>
											<Icon name="chevron-right" size={16} />
										</Button>
									</div>
								</Show>
							</div>
						)}
					</Show>
				</Modal>
			</section>
		</Show>
	)
}
