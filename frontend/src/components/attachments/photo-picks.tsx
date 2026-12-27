// Photos chosen for a new item or map entry; they are uploaded once it exists.
import { m } from 'shared/src/paraglide/messages'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

type PhotoPick = { file: File; url: string }

/** The chosen photos with their preview URLs. */
export function createPhotoPicks() {
	const [photos, setPhotos] = createSignal<PhotoPick[]>([])
	onCleanup(() => {
		for (const p of photos()) URL.revokeObjectURL(p.url)
	})
	return {
		photos,
		add: (files: File[]) =>
			setPhotos((p) => [
				...p,
				...files.map((file) => ({ file, url: URL.createObjectURL(file) })),
			]),
		remove(index: number) {
			const p = photos()[index]
			if (p) URL.revokeObjectURL(p.url)
			setPhotos((list) => list.filter((_, i) => i !== index))
		},
	}
}

/** "Take a photo" (rear camera) and "choose photos". */
export function PhotoPickButtons(props: {
	class: string
	disabled?: boolean
	onAdd: (files: File[]) => void
}) {
	let camera!: HTMLInputElement
	let picker!: HTMLInputElement
	const take = (input: HTMLInputElement) => {
		const files = [...(input.files ?? [])]
		input.value = ''
		if (files.length) props.onAdd(files)
	}
	return (
		<div class={props.class}>
			<Button
				type="button"
				variant="secondary"
				disabled={props.disabled}
				aria-label={m.item_new_take_photo()}
				onClick={() => camera.click()}
			>
				<Icon name="camera" size={18} />
				<span>{m.item_new_take_photo()}</span>
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={props.disabled}
				aria-label={m.item_new_pick_photo()}
				onClick={() => picker.click()}
			>
				<Icon name="photo" size={18} />
				<span>{m.item_new_pick_photo()}</span>
			</Button>
			<input
				ref={camera}
				type="file"
				accept="image/*"
				capture="environment"
				class="sr-only"
				tabIndex={-1}
				aria-hidden="true"
				onChange={(e) => take(e.currentTarget)}
			/>
			<input
				ref={picker}
				type="file"
				accept="image/*,.heic,.heif"
				multiple
				class="sr-only"
				tabIndex={-1}
				aria-hidden="true"
				data-testid="photo-input"
				onChange={(e) => take(e.currentTarget)}
			/>
		</div>
	)
}

export function PhotoPickList(props: {
	photos: PhotoPick[]
	disabled?: boolean
	onRemove: (index: number) => void
}) {
	return (
		<Show when={props.photos.length}>
			<ul class="photo-picks" aria-label={m.item_new_selected_photos()}>
				<For each={props.photos}>
					{(p, i) => (
						<li>
							<img
								src={p.url}
								alt={m.attachments_photo_alt({
									n: i() + 1,
									total: props.photos.length,
								})}
							/>
							<button
								type="button"
								class="photo-remove focus-ring"
								aria-label={m.item_new_remove_photo({ n: i() + 1 })}
								disabled={props.disabled}
								onClick={() => props.onRemove(i())}
							>
								<Icon name="x" size={16} />
							</button>
						</li>
					)}
				</For>
			</ul>
		</Show>
	)
}
