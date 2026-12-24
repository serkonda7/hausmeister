// Photos chosen for a new entry; they are uploaded once it exists.
import { m } from 'shared/src/paraglide/messages'
import { For, Show } from 'solid-js'
import { Button } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'

export type PickedPhoto = { file: File; url: string }

export function SiteFormPhotos(props: {
	photos: PickedPhoto[]
	disabled?: boolean
	onAdd: (files: File[]) => void
	onRemove: (index: number) => void
}) {
	let camera!: HTMLInputElement
	let picker!: HTMLInputElement
	const take = (input: HTMLInputElement) => {
		const files = [...(input.files ?? [])]
		input.value = ''
		if (files.length) props.onAdd(files)
	}

	return (
		<div class="stack">
			<span class="label-text label">{m.attachments_photos()}</span>
			<div class="siteform-position-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={props.disabled}
					onClick={() => camera.click()}
				>
					<Icon name="camera" size={18} />
					{m.item_new_take_photo()}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={props.disabled}
					onClick={() => picker.click()}
				>
					<Icon name="photo" size={18} />
					{m.item_new_pick_photo()}
				</Button>
			</div>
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
									class="photo-remove siteform-photo-remove focus-ring"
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
				data-testid="site-photo-input"
				onChange={(e) => take(e.currentTarget)}
			/>
		</div>
	)
}
