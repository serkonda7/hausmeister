// The base map with site markers. Tiles and label fonts come from OpenFreeMap (shared/src/maps.ts); MapLibre loads with the first map.
import { m } from 'shared/src/paraglide/messages'
import type { SiteShape } from 'shared/src/sites/shape'
import { createEffect, createSignal, on, onCleanup, onMount, Show, untrack } from 'solid-js'
import { Icon } from '~/components/ui/icons'
import { createDeviceTracker } from './device-tracker'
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
	/** Every position of the device from then on. */
	onPosition?: (point: MapPoint) => void
	/** The map moves here whenever this changes. */
	focus?: MapPoint
	/** A single draggable pin for choosing a position (also moved by arrow keys); omit for none. */
	picker?: MapPoint
	/** The pin was moved. Pass the point back as `picker`. */
	onPick?: (point: MapPoint) => void
	/** A line or area being drawn: clicks on the map add points, which can be dragged. */
	drawing?: SiteShape
	/** Points were added or moved. Pass them back in `drawing`. */
	onDraw?: (points: MapPoint[]) => void
	/** The points while one of them is being dragged; `onDraw` follows at the end. */
	onDrawing?: (points: MapPoint[]) => void
	/** Whether `drawing` is a distance being measured: its lengths are written along it. */
	measuring?: boolean
	/** Shows the measure button. */
	onToggleMeasure?: () => void
	/**
	 * Initial view, read once: `'fit'` shows all points (as soon as there are some),
	 * or a centre with zoom. Default: southern Germany.
	 */
	view?: View
	/** Where the map is after it moved. */
	onView?: (view: MapPoint & { zoom: number }) => void
	/** Whenever this changes and neither a marker is in view nor a `picker` set, the map moves to all markers. */
	reveal?: string
	/** Whenever this changes to another value, the map moves to all markers. */
	fitTo?: string
	/** The markers are a place and its numbered parts (see engine.tsx); read once. */
	parts?: boolean
	/** Lets the page scroll past it (see engine.tsx); read once. */
	embedded?: boolean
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
		const options = {
			interactive: interactive(),
			view: props.view,
			parts: props.parts,
			embedded: props.embedded,
		}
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
						onDraw: (points) => props.onDraw?.(points),
						onDrawing: (points) => props.onDrawing?.(points),
						onView: (view) => props.onView?.(view),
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

	// In one effect: the fit needs the markers that came with it.
	createEffect(
		on([engine, () => props.markers, () => props.fitTo], ([map, markers, key], previous) => {
			map?.setMarkers(markers ?? [])
			if (key && previous?.[0] && key !== previous[2]) map?.fit()
		}),
	)
	createEffect(() => engine()?.setPicker(props.picker))
	createEffect(() => engine()?.setDrawing(props.drawing, props.measuring))
	createEffect(() => {
		if (props.focus) engine()?.focus(props.focus)
	})
	// The first selection keeps a `view` the caller asked for; later ones move the map,
	// except a still one: nobody could move it back.
	createEffect(
		on([engine, () => props.selectedId], ([map, id], previous) => {
			map?.select(id, interactive() && (!!previous?.[0] || !props.view))
		}),
	)

	createEffect(
		on([engine, () => props.reveal], ([map, key], previous) => {
			if (key && previous?.[0] && !props.picker) map?.reveal()
		}),
	)

	const canFit = () => (props.markers?.length ?? 0) > 1 || (props.drawing?.points.length ?? 0) > 1

	let lastPosition: MapPoint | undefined
	const tracker = createDeviceTracker({
		onFound: (point) => {
			engine()?.goToPosition(point)
			props.onLocate?.(point)
		},
		onChange: (point, heading) => {
			setNoPosition(false)
			engine()?.showPosition(point, heading)
			// Turning on the spot repeats the position.
			if (point !== lastPosition) props.onPosition?.(point)
			lastPosition = point
		},
		onFailed: () => setNoPosition(true),
	})
	const locate = () => {
		setNoPosition(false)
		tracker.start()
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
					<div class="site-map-controls">
						<Show when={props.onToggleMeasure}>
							<button
								type="button"
								aria-label={m.map_measure()}
								title={m.map_measure()}
								aria-pressed={!!props.measuring}
								onClick={() => props.onToggleMeasure?.()}
							>
								<Icon name="ruler" />
							</button>
						</Show>
						<Show when={canFit()}>
							<button
								type="button"
								aria-label={m.map_fit()}
								title={m.map_fit()}
								onClick={() => engine()?.fitAll()}
							>
								<Icon name="arrows-maximize" />
							</button>
						</Show>
						<button type="button" aria-label={m.map_locate()} onClick={locate}>
							<Icon name="current-location" />
						</button>
					</div>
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
export function SiteMapPreview(props: {
	site: MapMarker
	/** Whether there are any is read once. */
	parts: MapMarker[]
	selectedId?: string
}) {
	const hasParts = untrack(() => props.parts.length > 0)
	return (
		<SiteMap
			interactive={false}
			class={hasParts ? undefined : 'site-map-preview'}
			parts={hasParts}
			view={hasParts ? 'fit' : { lat: props.site.lat, lng: props.site.lng, zoom: 13 }}
			markers={[props.site, ...props.parts]}
			selectedId={props.selectedId}
		/>
	)
}
