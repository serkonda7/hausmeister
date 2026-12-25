// A location's photos: the gallery of item attachments, and the upload queue
// behind a button so it takes no room until asked for.
import { useQueryClient } from '@tanstack/solid-query'
import { locationPhotoUrl } from 'shared/src/items/constants'
import type { LocationDetail } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show } from 'solid-js'
import { GalleryView } from '~/components/attachments/gallery'
import { uploadLocationPhoto } from '~/components/attachments/upload-client'
import { UploadQueue } from '~/components/attachments/upload-queue'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { rpc } from '~/lib/rpc'
import { runAction } from '~/lib/run-action'

export function LocationPhotos(props: { location: LocationDetail }) {
	const qc = useQueryClient()
	const [adding, setAdding] = createSignal(false)
	// Detail and tree both show the cover.
	const refresh = () => qc.invalidateQueries({ queryKey: ['locations'] })

	async function change(action: () => Promise<unknown>, success?: string) {
		const r = await runAction(action, { success })
		if (r) await refresh()
		return !!r
	}

	return (
		<Show when={props.location.photos.length || props.location.canEdit}>
			<section class="location-photos stack gap-3" aria-label={m.attachments_photos()}>
				<GalleryView
					photos={props.location.photos}
					loaded
					url={locationPhotoUrl}
					alt={(n, total) =>
						m.locations_photo_alt({ name: props.location.name, n, total })
					}
					deleteQuestion={() => m.locations_photo_delete_question()}
					editable={props.location.canEdit}
					onMove={(i, delta) =>
						change(() =>
							rpc.locations.movePhoto({
								id: props.location.photos[i]!.id,
								direction: delta < 0 ? 'back' : 'forward',
							}),
						)
					}
					onCover={(id) =>
						change(() => rpc.locations.setCoverPhoto({ id }), m.attachments_cover_set())
					}
					onDelete={(id) =>
						change(() => rpc.locations.deletePhoto({ id }), m.attachments_deleted())
					}
				/>
				<Show when={props.location.canEdit}>
					<div class="cluster">
						<Button
							variant="outline"
							aria-expanded={adding()}
							onClick={() => setAdding(!adding())}
						>
							<Icon name="upload" size={16} />
							{m.locations_photos_add()}
						</Button>
						<Show when={!props.location.photos.length && !adding()}>
							<p class="hint">{m.locations_photos_empty_hint()}</p>
						</Show>
					</div>
					{/* Stays mounted once closed, so running uploads keep their rows. */}
					<div hidden={!adding()}>
						<UploadQueue
							kinds={['photo']}
							upload={async (file, _kind, onProgress) => {
								const r = await uploadLocationPhoto(
									props.location.id,
									file,
									onProgress,
								)
								if (r.ok) await refresh()
								return r
							}}
						/>
					</div>
				</Show>
			</section>
		</Show>
	)
}
