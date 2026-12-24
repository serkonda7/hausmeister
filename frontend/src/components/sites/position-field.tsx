// Choosing where a site is: typed coordinates, the device's position, a photo's
// EXIF position, or the pin on a small map. The value is the typed text.
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createSignal, on, Show, untrack } from 'solid-js'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { RequiredMark } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { firstGpsPosition } from '~/lib/sites/exif-gps'
import { formatCoordinates, parseCoordinates } from './position-parse'

/** How the current value came about. */
export type PositionSource = 'typed' | 'device' | 'photo' | 'map'

type Note = { text: string; error?: boolean }

export function PositionField(props: {
	id: string
	value: string
	onChange: (value: string, source: PositionSource) => void
	error?: string
	disabled?: boolean
	/** Photos chosen for upload: their position pre-fills an empty field. */
	photos?: File[]
	/** Photos picked here for their position (create: they are uploaded, too). */
	onPickedPhotos?: (files: File[]) => void
}) {
	const [note, setNote] = createSignal<Note>()
	const [locating, setLocating] = createSignal(false)
	const [focus, setFocus] = createSignal<MapPoint>()
	const point = () => parseCoordinates(props.value)
	const start = untrack(point)
	let input!: HTMLInputElement
	let picker!: HTMLInputElement

	function apply(at: MapPoint, source: PositionSource, message?: string) {
		props.onChange(formatCoordinates(at), source)
		setNote(message ? { text: message } : undefined)
		if (source !== 'map') setFocus(at)
	}

	function locate() {
		if (!navigator.geolocation) {
			return setNote({ text: m.siteform_position_unavailable(), error: true })
		}
		setLocating(true)
		setNote({ text: m.siteform_position_locating() })
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				setLocating(false)
				apply(
					{ lat: coords.latitude, lng: coords.longitude },
					'device',
					m.siteform_position_accuracy({
						meters: Math.max(1, Math.round(coords.accuracy)),
					}),
				)
			},
			(e) => {
				setLocating(false)
				setNote({
					text:
						e.code === e.PERMISSION_DENIED
							? m.siteform_position_denied()
							: m.siteform_position_unavailable(),
					error: true,
				})
			},
			{ enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
		)
	}

	async function fromPhotos(files: File[]) {
		const at = await firstGpsPosition(files)
		if (at) apply(at, 'photo', m.siteform_position_from_photo_done())
		else setNote({ text: m.siteform_position_photo_none(), error: true })
	}

	createEffect(
		on(
			() => props.photos,
			(photos) => {
				if (!photos?.length || props.value.trim()) return
				void firstGpsPosition(photos).then((at) => {
					// Not over a position chosen while the files were read.
					if (at && !props.value.trim()) {
						apply(at, 'photo', m.siteform_position_from_photo_done())
					}
				})
			},
			{ defer: true },
		),
	)

	/** The message for a filled field that isn't a position. */
	const typedError = () =>
		props.value.trim() && !point() ? m.siteform_position_invalid() : undefined
	const error = () => props.error ?? typedError()

	return (
		<div class="stack">
			<label for={props.id} class="label-text">
				{m.siteform_position()}
				<RequiredMark />
			</label>
			<Input
				ref={input}
				id={props.id}
				required
				inputmode="text"
				autocomplete="off"
				placeholder={m.siteform_position_placeholder()}
				aria-invalid={error() ? true : undefined}
				aria-describedby={`${props.id}-note`}
				disabled={props.disabled}
				value={props.value}
				onInput={(e) => {
					setNote(undefined)
					props.onChange(e.currentTarget.value, 'typed')
				}}
				onChange={() => {
					const at = point()
					if (at) setFocus(at)
				}}
			/>
			<div id={`${props.id}-note`} class="stack gap-1">
				<Show when={error()}>
					<p class="error-text medium">{error()}</p>
				</Show>
				<div role="status">
					<Show when={note()}>
						{(n) => <p class={n().error ? 'error-text' : 'hint'}>{n().text}</p>}
					</Show>
				</div>
			</div>
			<div class="siteform-position-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={props.disabled || locating()}
					onClick={locate}
				>
					<Icon name="current-location" size={18} />
					{m.siteform_position_current()}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={props.disabled}
					onClick={() =>
						props.photos?.length ? void fromPhotos(props.photos) : picker.click()
					}
				>
					<Icon name="photo" size={18} />
					{m.siteform_position_from_photo()}
				</Button>
				<input
					ref={picker}
					type="file"
					accept="image/*"
					class="sr-only"
					tabIndex={-1}
					aria-hidden="true"
					data-testid="position-photo-input"
					onChange={(e) => {
						const files = [...(e.currentTarget.files ?? [])]
						e.currentTarget.value = ''
						if (!files.length) return
						void fromPhotos(files)
						props.onPickedPhotos?.(files)
					}}
				/>
			</div>
			<div class="siteform-map">
				<SiteMap
					view={start ? { ...start, zoom: 15 } : undefined}
					picker={point()}
					focus={focus()}
					onLocate={(at) => !props.disabled && apply(at, 'device')}
					onPick={(at) => !props.disabled && apply(at, 'map')}
					onMapClick={(at) => !props.disabled && apply(at, 'map')}
				/>
				<p class="hint">{m.siteform_position_map_hint()}</p>
			</div>
		</div>
	)
}
