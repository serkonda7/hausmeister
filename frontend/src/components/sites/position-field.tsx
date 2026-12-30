// Choosing where a site is: typed coordinates, the device's position, or
// the pin on a small map. The value is the typed text.
import { m } from 'shared/src/paraglide/messages'
import { createSignal, Show, untrack } from 'solid-js'
import { type MapPoint, SiteMap } from '~/components/map/site-map'
import { Button } from '~/components/ui/button'
import { RequiredMark } from '~/components/ui/form-row'
import { Icon } from '~/components/ui/icons'
import { Input } from '~/components/ui/input'
import { formatCoordinates, parseCoordinates } from './position-parse'

/** What a position was taken from. */
type PositionSource = 'device' | 'map'

type Note = { text: string; error?: boolean }

export function PositionField(props: {
	id: string
	value: string
	onChange: (value: string) => void
	error?: string
	disabled?: boolean
}) {
	const [note, setNote] = createSignal<Note>()
	const [locating, setLocating] = createSignal(false)
	const [focus, setFocus] = createSignal<MapPoint>()
	const point = () => parseCoordinates(props.value)
	const start = untrack(point)
	let input!: HTMLInputElement

	function apply(at: MapPoint, source: PositionSource, message?: string) {
		props.onChange(formatCoordinates(at))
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
			<div class="siteform-position">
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
						props.onChange(e.currentTarget.value)
					}}
					onChange={() => {
						const at = point()
						if (at) setFocus(at)
					}}
				/>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label={m.siteform_position_current()}
					title={m.siteform_position_current()}
					disabled={props.disabled || locating()}
					onClick={locate}
				>
					<Icon name="current-location" size={18} />
				</Button>
			</div>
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
