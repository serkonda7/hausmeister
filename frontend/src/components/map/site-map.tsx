// The base map with site markers. Tiles and label fonts come from OpenFreeMap (shared/src/maps.ts); MapLibre loads with the first map.
import { m } from 'shared/src/paraglide/messages'
import { createEffect, createMemo, createSignal, on, onCleanup, onMount, Show } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import type { Engine, View } from './engine'
import type { MapMarker, MapPoint } from './types'

export type { MapMarker, MapPoint, View }

export type SiteMapProps = {
	/** Pins with the category icon; close ones are grouped with a count. */
	markers?: MapMarker[]
	/** Highlighted marker; the map eases to it when this changes. */
	selectedId?: string
	/** A marker was activated. */
	onSelect?: (id: string) => void
	/** A click on the map itself (not on a marker). */
	onMapClick?: (point: MapPoint) => void
	/** Right click or long press on the map itself. */
	onContextMenu?: (point: MapPoint) => void
	/** The "my location" button found the device. */
	onLocate?: (point: MapPoint) => void
	/** The map moves here whenever this changes. */
	focus?: MapPoint
	/** A single draggable pin for choosing a position (also moved by arrow keys); omit for none. */
	picker?: MapPoint
	/** The pin was moved. Pass the point back as `picker`. */
	onPick?: (point: MapPoint) => void
	/**
	 * Initial view, read once: `'fit'` shows all points (as soon as there are some),
	 * or a centre with zoom. Default: southern Germany.
	 */
	view?: View
	/** The markers are a place and its numbered parts (see engine.tsx); read once. */
	parts?: boolean
	/** `false`: a still picture without controls. Default `true`. */
	interactive?: boolean
	/** Sizes the map; it fills its container by default (at least 16rem high). */
	class?: string
}

const hasWebGl = () => !!document.createElement('canvas').getContext('webgl2')

export function SiteMap(props: SiteMapProps) {
	const [engine, setEngine] = createSignal<Engine>()
	const [failed, setFailed] = createSignal(false)
	const [noPosition, setNoPosition] = createSignal(false)
	const webGl = hasWebGl()
	const interactive = () => props.interactive !== false
	let canvas!: HTMLDivElement
	let disposed = false

	onMount(() => {
		if (!webGl) return
		const options = { interactive: interactive(), view: props.view, parts: props.parts }
		void import('./engine')
			.then(({ createEngine }) => {
				if (disposed) return
				setEngine(
					createEngine(canvas, {
						...options,
						onSelect: (id) => props.onSelect?.(id),
						onMapClick: (point) => props.onMapClick?.(point),
						onContextMenu: (point) => props.onContextMenu?.(point),
						onPick: (point) => props.onPick?.(point),
						onFailed: setFailed,
					}),
				)
			})
			.catch((err) => {
				console.error('[map]', err)
				setFailed(true)
			})
	})
	onCleanup(() => {
		disposed = true
		engine()?.destroy()
	})

	createEffect(() => engine()?.setMarkers(props.markers ?? []))
	createEffect(() => engine()?.setPicker(props.picker))
	createEffect(() => {
		if (props.focus) engine()?.focus(props.focus)
	})
	// The first selection keeps a `view` the caller asked for; later ones move the map.
	createEffect(
		on([engine, () => props.selectedId], ([map, id], previous) => {
			map?.select(id, !!previous?.[0] || !props.view)
		}),
	)

	const locate = () => {
		setNoPosition(false)
		if (!navigator.geolocation) return setNoPosition(true)
		navigator.geolocation.getCurrentPosition(
			({ coords }) => {
				const point = { lat: coords.latitude, lng: coords.longitude }
				engine()?.showPosition(point)
				props.onLocate?.(point)
			},
			() => setNoPosition(true),
			{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
		)
	}

	return (
		<div class={props.class ? `site-map ${props.class}` : 'site-map'}>
			<div ref={canvas} class="site-map-canvas" />
			<Show when={webGl} fallback={<p class="site-map-empty">{m.map_no_webgl()}</p>}>
				<div class="site-map-notes" role="status">
					<Show when={!engine() && !failed()}>
						<p>{m.map_loading()}</p>
					</Show>
					<Show when={failed()}>
						<p>{m.map_load_failed()}</p>
					</Show>
					<Show when={noPosition()}>
						<p>{m.map_locate_failed()}</p>
					</Show>
				</div>
				<Show when={interactive() && engine()}>
					{(map) => (
						<div class="site-map-controls">
							<button
								type="button"
								aria-label={m.map_zoom_in()}
								onClick={() => map().zoomBy(1)}
							>
								<Icon name="plus" />
							</button>
							<button
								type="button"
								aria-label={m.map_zoom_out()}
								onClick={() => map().zoomBy(-1)}
							>
								<Icon name="minus" />
							</button>
							<Show when={(props.markers?.length ?? 0) > 1}>
								<button
									type="button"
									aria-label={m.map_fit()}
									title={m.map_fit()}
									onClick={() => map().fitAll()}
								>
									<Icon name="arrows-maximize" />
								</button>
							</Show>
							<button type="button" aria-label={m.map_locate()} onClick={locate}>
								<Icon name="current-location" />
							</button>
						</div>
					)}
				</Show>
			</Show>
			<p class="site-map-attribution">
				<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
					© OpenStreetMap
				</a>
				{' · '}
				<a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">
					© OpenMapTiles
				</a>
				{' · '}
				<a href="https://openfreemap.org" target="_blank" rel="noreferrer">
					OpenFreeMap
				</a>
			</p>
		</div>
	)
}

/** A small still map of a site and its parts, for its page. */
export function SiteMapPreview(
	props: MapPoint & {
		label: string
		gone: boolean
		icon: MapMarker['icon']
		/** More pins; all are fitted into view. Read once for the view: key on their positions. */
		parts?: MapMarker[]
		class?: string
	},
) {
	const markers = createMemo((): MapMarker[] => [
		{
			id: 'site',
			lat: props.lat,
			lng: props.lng,
			label: props.label,
			gone: props.gone,
			icon: props.icon,
		},
		...(props.parts ?? []),
	])
	return (
		<SiteMap
			interactive={false}
			class={props.class ? `site-map-preview ${props.class}` : 'site-map-preview'}
			view={props.parts?.length ? 'fit' : { lat: props.lat, lng: props.lng, zoom: 13 }}
			parts={!!props.parts?.length}
			markers={markers()}
		/>
	)
}
