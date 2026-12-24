// Everything that needs MapLibre. Imported lazily by site-map.tsx, so none of it is in the initial bundle.
import {
	type GeoJSONSource,
	LngLatBounds,
	Map as MapLibre,
	Marker,
	setWorkerUrl,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { m } from 'shared/src/paraglide/messages'
import { render } from 'solid-js/web'
import { Icon } from '~/components/ui/icons'
import './maplibre.css'
import { cluster } from './cluster'
import { BASE_SOURCE, mapStyle } from './style'
import type { MapMarker, MapPoint, MapRouteStop, MapStatus } from './types'

// A real same-origin file (CSP `worker-src 'self'`), never a blob: worker.
setWorkerUrl(workerUrl)

export type View = 'fit' | (MapPoint & { zoom: number }) | undefined

export type EngineOptions = {
	interactive: boolean
	view: View
	onSelect: (id: string) => void
	onMapClick: (point: MapPoint) => void
	/** Right click or long press on the map itself. */
	onContextMenu: (point: MapPoint) => void
	onPick: (point: MapPoint) => void
	/** Whether the last request for map data failed; tiles load again once the connection is back. */
	onFailed: (failed: boolean) => void
}

const SOUTH_GERMANY = { lat: 48.6, lng: 10.2, zoom: 6.5 }
const CLUSTER_RADIUS = 36
/** From this zoom on every marker stands alone. */
const UNCLUSTERED_ZOOM = 16

const STATUS: Record<MapStatus, () => string> = {
	visited: m.map_status_visited,
	planned: m.map_status_planned,
	gone: m.map_status_gone,
}

/** A marker element: a 44px button (or plain image) around the visible dot. */
function markerElement(interactive: boolean, className: string) {
	const el: HTMLElement = document.createElement(interactive ? 'button' : 'div')
	if (el instanceof HTMLButtonElement) el.type = 'button'
	else el.setAttribute('role', 'img')
	el.className = `map-marker ${className}`
	const dot = el.appendChild(document.createElement('span'))
	dot.className = 'map-dot'
	return { el, dot }
}

type Entry = { data: MapMarker; marker: Marker; el: HTMLElement; dot: HTMLElement; off: () => void }

export function createEngine(container: HTMLElement, options: EngineOptions) {
	const { interactive } = options
	const start = typeof options.view === 'object' ? options.view : SOUTH_GERMANY
	const map = new MapLibre({
		container,
		style: mapStyle(),
		center: [start.lng, start.lat],
		zoom: start.zoom,
		minZoom: 1,
		maxZoom: 18,
		interactive,
		attributionControl: false,
		dragRotate: false,
		pitchWithRotate: false,
		touchPitch: false,
		locale: { 'Map.Title': m.map_label() },
	})
	map.touchZoomRotate.disableRotation()
	map.keyboard.disableRotation()

	const entries = new Map<string, Entry>()
	let selected: string | undefined
	let groups: Marker[] = []
	let stops: Marker[] = []
	let route: MapRouteStop[] = []
	let picker: Marker | undefined
	let position: Marker | undefined
	/** `view: 'fit'` waits for the first points, unless the map was moved before. */
	let fitPending = options.view === 'fit'

	map.on('movestart', (e) => {
		if (e.originalEvent) fitPending = false
	})
	map.on('error', (e) => {
		console.warn('[map]', e.error)
		options.onFailed(true)
	})
	map.on('sourcedata', (e) => {
		if (e.sourceId === BASE_SOURCE && e.tile?.state === 'loaded') options.onFailed(false)
	})
	map.on('click', (e) => {
		const target = e.originalEvent.target
		if (target instanceof Element && target.closest('.map-marker')) return
		options.onMapClick({ lat: e.lngLat.lat, lng: e.lngLat.lng })
	})

	const onMarker = (e: Event) => e.target instanceof Element && !!e.target.closest('.map-marker')
	const context = (at: { lat: number; lng: number }) =>
		options.onContextMenu({ lat: at.lat, lng: at.lng })
	map.on('contextmenu', (e) => {
		if (!onMarker(e.originalEvent)) context(e.lngLat.wrap())
	})
	// iOS sends no contextmenu for a long press.
	let press: ReturnType<typeof setTimeout> | undefined
	const release = () => clearTimeout(press)
	map.on('touchstart', (e) => {
		release()
		if (e.originalEvent.touches.length !== 1 || onMarker(e.originalEvent)) return
		const at = e.lngLat.wrap()
		press = setTimeout(() => context(at), 600)
	})
	for (const type of ['touchend', 'touchcancel', 'movestart'] as const) map.on(type, release)
	map.on('touchmove', (e) => {
		if (e.originalEvent.touches.length > 1) release()
	})

	function fit() {
		const points: MapPoint[] = [...[...entries.values()].map((e) => e.data), ...route]
		const at = picker?.getLngLat()
		if (at) points.push(at)
		if (!points.length) return
		fitPending = false
		const bounds = new LngLatBounds()
		for (const p of points) bounds.extend([p.lng, p.lat])
		const padding = Math.min(56, container.clientWidth / 6, container.clientHeight / 6)
		// The zoom buttons sit on the right: keep pins out from under them.
		const right = interactive && container.clientWidth > 320 ? padding + 40 : padding
		map.fitBounds(bounds, {
			padding: { top: padding, bottom: padding, left: padding, right },
			maxZoom: 14,
			duration: 0,
		})
		layout()
	}

	/** Shows each marker alone or as part of a counted group. */
	function layout() {
		for (const g of groups) g.remove()
		groups = []
		const zoom = map.getZoom()
		const rest = [...entries.values()].map((e) => e.data).filter((d) => d.id !== selected)
		const clustered =
			interactive && zoom < UNCLUSTERED_ZOOM
				? cluster(rest, zoom, CLUSTER_RADIUS)
				: rest.map((d) => [d])
		const alone = new Set(clustered.filter((g) => g.length === 1).map((g) => g[0]?.id))
		for (const [id, entry] of entries) {
			if (id === selected || alone.has(id)) entry.marker.addTo(map)
			else entry.marker.remove()
		}
		for (const group of clustered) {
			if (group.length < 2) continue
			const { el, dot } = markerElement(true, 'map-cluster')
			dot.textContent = String(group.length)
			el.setAttribute('aria-label', m.map_cluster({ count: group.length }))
			const bounds = new LngLatBounds()
			for (const p of group) bounds.extend([p.lng, p.lat])
			el.addEventListener('click', () => {
				map.fitBounds(bounds, { padding: 64, maxZoom: UNCLUSTERED_ZOOM })
			})
			groups.push(new Marker({ element: el }).setLngLat(bounds.getCenter()).addTo(map))
		}
	}
	map.on('zoomend', layout)

	function paint(entry: Entry) {
		const { data, el } = entry
		const isSelected = data.id === selected
		el.classList.toggle('selected', isSelected)
		if (interactive) el.setAttribute('aria-pressed', String(isSelected))
	}

	function setMarkers(markers: MapMarker[]) {
		const seen = new Set<string>()
		for (const data of markers) {
			seen.add(data.id)
			let entry = entries.get(data.id)
			if (entry && (entry.data.icon !== data.icon || entry.data.status !== data.status)) {
				remove(data.id, entry)
				entry = undefined
			}
			if (!entry) {
				const { el, dot } = markerElement(interactive, data.status)
				const icon = data.icon
				const off = render(
					() => (typeof icon === 'string' ? <Icon name={icon} size={16} /> : icon),
					dot,
				)
				el.addEventListener('click', () => options.onSelect(data.id))
				const marker = new Marker({ element: el })
				entry = { data, marker, el, dot, off }
				entries.set(data.id, entry)
			}
			entry.data = data
			entry.marker.setLngLat([data.lng, data.lat])
			entry.el.setAttribute(
				'aria-label',
				data.hideStatus
					? data.label
					: m.map_marker_label({ label: data.label, status: STATUS[data.status]() }),
			)
			entry.el.title = data.label
			paint(entry)
		}
		for (const [id, entry] of entries) if (!seen.has(id)) remove(id, entry)
		if (fitPending) fit()
		layout()
	}

	function remove(id: string, entry: Entry) {
		entry.marker.remove()
		entry.off()
		entries.delete(id)
	}

	function ease(point: MapPoint, minZoom: number) {
		// MapLibre skips the animation for prefers-reduced-motion.
		map.easeTo({ center: [point.lng, point.lat], zoom: Math.max(map.getZoom(), minZoom) })
	}

	/** Highlights a marker; `move` also brings it to the centre. */
	function select(id: string | undefined, move: boolean) {
		selected = id
		for (const entry of entries.values()) paint(entry)
		for (const stop of stops) {
			const el = stop.getElement()
			el.classList.toggle('selected', el.dataset.id === id)
		}
		layout()
		const target = id ? (entries.get(id)?.data ?? route.find((s) => s.id === id)) : undefined
		if (target && move) {
			fitPending = false
			ease(target, 12)
		}
	}

	function drawRoute() {
		const data = {
			type: 'Feature' as const,
			properties: {},
			geometry: {
				type: 'LineString' as const,
				coordinates: route.map((s) => [s.lng, s.lat]),
			},
		}
		const source = map.getSource<GeoJSONSource>('route')
		if (source) return void source.setData(data)
		map.addSource('route', { type: 'geojson', data })
		map.addLayer({
			id: 'route',
			type: 'line',
			source: 'route',
			paint: { 'line-color': '#50db62', 'line-width': 3.5, 'line-dasharray': [2, 1.6] },
		})
	}
	let loaded = false
	map.on('style.load', () => {
		loaded = true
		if (route.length) drawRoute()
	})

	function setRoute(next: MapRouteStop[]) {
		route = next
		if (loaded) drawRoute()
		for (const stop of stops) stop.remove()
		stops = route.map((s, i) => {
			const { el, dot } = markerElement(interactive, 'map-stop')
			dot.textContent = String(i + 1)
			el.dataset.id = s.id
			el.classList.toggle('selected', s.id === selected)
			el.setAttribute('aria-label', m.map_stop({ number: i + 1, label: s.label }))
			el.title = s.label
			el.addEventListener('click', () => options.onSelect(s.id))
			return new Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map)
		})
		if (fitPending) fit()
	}

	function setPicker(point: MapPoint | undefined) {
		if (!point) {
			picker?.remove()
			picker = undefined
			return
		}
		if (!picker) {
			const { el, dot } = markerElement(true, 'map-picker')
			render(() => <Icon name="map-pin" size={20} />, dot)
			el.setAttribute('aria-label', m.map_picker())
			const marker = new Marker({ element: el, draggable: true }).setLngLat([
				point.lng,
				point.lat,
			])
			const report = () => {
				const { lat, lng } = marker.getLngLat().wrap()
				options.onPick({ lat, lng })
			}
			marker.on('dragend', report)
			// Arrow keys move it for keyboard users (Shift: faster).
			el.addEventListener('keydown', (e) => {
				const step = e.shiftKey ? 40 : 8
				const move = {
					ArrowLeft: [-step, 0],
					ArrowRight: [step, 0],
					ArrowUp: [0, -step],
					ArrowDown: [0, step],
				}[e.key]
				if (!move) return
				e.preventDefault()
				e.stopPropagation()
				const at = map.project(marker.getLngLat())
				marker.setLngLat(map.unproject([at.x + (move[0] ?? 0), at.y + (move[1] ?? 0)]))
				report()
			})
			picker = marker.addTo(map)
		}
		picker.setLngLat([point.lng, point.lat])
		if (fitPending) fit()
	}

	return {
		setMarkers,
		select,
		setRoute,
		setPicker,
		zoomBy: (delta: number) => void map.easeTo({ zoom: map.getZoom() + delta }),
		/** Brings a point into view, close enough to place a pin. */
		focus(point: MapPoint) {
			fitPending = false
			ease(point, 15)
		},
		/** Marks the device's position and moves there. */
		showPosition(point: MapPoint) {
			if (!position) {
				const el = document.createElement('div')
				el.className = 'map-position'
				el.setAttribute('role', 'img')
				el.setAttribute('aria-label', m.map_position())
				position = new Marker({ element: el })
			}
			position.setLngLat([point.lng, point.lat]).addTo(map)
			fitPending = false
			ease(point, 13)
		},
		destroy() {
			release()
			for (const [id, entry] of entries) remove(id, entry)
			map.remove()
		},
	}
}

export type Engine = ReturnType<typeof createEngine>
