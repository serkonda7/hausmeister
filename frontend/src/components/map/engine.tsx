// Everything that needs MapLibre. Imported lazily by site-map.tsx, so none of it is in the initial bundle.
import {
	type GeoJSONSource,
	LngLatBounds,
	Map as MapLibre,
	Marker,
	ScaleControl,
	setWorkerUrl,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { m } from 'shared/src/paraglide/messages'
import { SITE_SHAPE_POINTS_MAX, type SiteShape } from 'shared/src/sites/shape'
import { render } from 'solid-js/web'
import { Icon } from '~/components/ui/icons'
import './maplibre.css'
import { cluster } from './cluster'
import { BASE_SOURCE, mapStyle, SHAPE_FILL, SHAPE_LINE, SHAPE_SOURCE } from './style'
import type { MapMarker, MapPoint } from './types'

// A real same-origin file (CSP `worker-src 'self'`), never a blob: worker.
setWorkerUrl(workerUrl)

export type View = 'fit' | (MapPoint & { zoom: number }) | undefined

export type EngineOptions = {
	interactive: boolean
	view: View
	/**
	 * A place and its numbered parts: never grouped (a count would read as a part's
	 * number), fitted closer, and clear of the attribution line.
	 */
	parts?: boolean
	/** Inside a scrolling page: moving it takes two fingers, zooming Ctrl and the wheel. */
	embedded?: boolean
	onSelect: (id: string) => void
	onMapClick: (point: MapPoint) => void
	/** Right click or long press on the map itself. */
	onContextMenu: (point: MapPoint) => void
	onPick: (point: MapPoint) => void
	/** Points of the drawing were added or moved. */
	onDraw: (points: MapPoint[]) => void
	/** The map came to rest somewhere. */
	onView: (view: MapPoint & { zoom: number }) => void
	/** Whether the last request for map data failed; tiles load again once the connection is back. */
	onFailed: (failed: boolean) => void
}

const SOUTH_GERMANY = { lat: 48.6, lng: 10.2, zoom: 6.5 }
const CLUSTER_RADIUS = 36
/** From this zoom on every marker stands alone. */
const UNCLUSTERED_ZOOM = 16
/** From this zoom on markers show their names, where there is room. */
const NAMES_ZOOM = 14
/** How far the middle of a pin's head is above its foot (see .map-pin in map.css). */
const HEAD_OFFSET = 26

/** How far beside a line a tap still counts. */
const SHAPE_REACH = 8

/** An unfinished area is a line; a single point is nothing yet. */
function shapeFeature(id: string, { kind, points }: SiteShape, selected: boolean) {
	const line = points.map((p) => [p.lng, p.lat])
	if (line.length < 2) return []
	const closed = kind === 'area' && line.length > 2
	return [
		{
			type: 'Feature' as const,
			properties: { id, selected },
			geometry: closed
				? { type: 'Polygon' as const, coordinates: [[...line, line[0]!]] }
				: { type: 'LineString' as const, coordinates: line },
		},
	]
}

/** Rounded like typed coordinates: about 10 cm. */
function drawnPoint(at: { wrap: () => { lat: number; lng: number } }): MapPoint {
	const { lat, lng } = at.wrap()
	return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }
}

/** Arrow keys move a draggable marker for keyboard users (Shift: faster). */
function moveByKeys(map: MapLibre, el: HTMLElement, marker: Marker, report: () => void) {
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
}

/** A marker element: a 44px button (or plain image) around the visible shape. */
function markerElement(interactive: boolean, className: string) {
	const el: HTMLElement = document.createElement(interactive ? 'button' : 'div')
	if (el instanceof HTMLButtonElement) el.type = 'button'
	else el.setAttribute('role', 'img')
	el.className = `map-marker ${className}`
	const dot = el.appendChild(document.createElement('span'))
	dot.className = 'map-dot'
	return { el, dot }
}

const stateClass = (d: MapMarker) =>
	[
		d.part ? 'map-part' : 'map-pin',
		d.personal && 'personal',
		d.gone && 'gone',
		d.muted && 'muted-pin',
		d.unconfirmed && 'unconfirmed',
	]
		.filter(Boolean)
		.join(' ')

function markerLabel(d: MapMarker) {
	const label = d.gone ? m.map_marker_gone({ label: d.label }) : d.label
	return d.unconfirmed ? m.map_marker_unconfirmed({ label }) : label
}

/** A pin stands on its place with the needle's foot, a part is centred on it. */
const createMarker = (el: HTMLElement, d: MapMarker) =>
	new Marker({ element: el, anchor: d.part ? 'center' : 'bottom' })

const overlaps = (a: DOMRect, b: DOMRect) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

type Entry = {
	data: MapMarker
	marker: Marker
	el: HTMLElement
	dot: HTMLElement
	name: HTMLElement
	off: () => void
}

export function createEngine(container: HTMLElement, options: EngineOptions) {
	const { interactive } = options
	const start = typeof options.view === 'object' ? options.view : SOUTH_GERMANY
	const map = new MapLibre({
		container,
		style: mapStyle(getComputedStyle(container).getPropertyValue('--primary').trim()),
		center: [start.lng, start.lat],
		zoom: start.zoom,
		minZoom: 1,
		maxZoom: 18,
		interactive,
		attributionControl: false,
		dragRotate: false,
		pitchWithRotate: false,
		touchPitch: false,
		cooperativeGestures: !!options.embedded,
		locale: {
			'Map.Title': m.map_label(),
			'CooperativeGesturesHandler.WindowsHelpText': m.map_gesture_ctrl(),
			'CooperativeGesturesHandler.MacHelpText': m.map_gesture_cmd(),
			'CooperativeGesturesHandler.MobileHelpText': m.map_gesture_touch(),
		},
	})
	map.touchZoomRotate.disableRotation()
	map.keyboard.disableRotation()
	// Placed above the attribution line (map.css).
	if (interactive) map.addControl(new ScaleControl({ maxWidth: 80 }), 'bottom-left')

	const entries = new Map<string, Entry>()
	let selected: string | undefined
	let groups: Marker[] = []
	let picker: Marker | undefined
	let position: Marker | undefined
	let drawing: SiteShape | undefined
	/** The draggable points of the drawing, in its order. */
	const corners: Marker[] = []
	let styleReady = false
	/** `view: 'fit'` waits for the first points, unless the map was moved before. */
	let fitPending = options.view === 'fit'

	map.on('movestart', (e) => {
		if (e.originalEvent) fitPending = false
	})
	map.on('moveend', () => {
		if (fitPending) return
		const { lat, lng } = map.getCenter().wrap()
		options.onView({ lat, lng, zoom: map.getZoom() })
	})
	map.on('error', (e) => {
		console.warn('[map]', e.error)
		options.onFailed(true)
	})
	map.on('sourcedata', (e) => {
		if (e.sourceId === BASE_SOURCE && e.tile?.state === 'loaded') options.onFailed(false)
	})
	map.once('style.load', () => {
		styleReady = true
		paintShapes()
	})
	map.on('click', (e) => {
		const target = e.originalEvent.target
		if (target instanceof Element && target.closest('.map-marker')) return
		if (drawing) {
			if (drawing.points.length < SITE_SHAPE_POINTS_MAX) {
				// A map still waiting to fit must not jump to the first point.
				fitPending = false
				options.onDraw([...drawing.points, drawnPoint(e.lngLat)])
			}
			return
		}
		const shape = shapeAt(e.point)
		if (shape) return options.onSelect(shape)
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

	/** The part whose line, outline or area is at a spot of the screen. */
	function shapeAt({ x, y }: { x: number; y: number }): string | undefined {
		if (!styleReady) return
		const hits = map.queryRenderedFeatures(
			[
				[x - SHAPE_REACH, y - SHAPE_REACH],
				[x + SHAPE_REACH, y + SHAPE_REACH],
			],
			{ layers: [SHAPE_FILL, SHAPE_LINE] },
		)
		const id: unknown = hits[0]?.properties.id
		return typeof id === 'string' ? id : undefined
	}
	map.on('mousemove', (e) => {
		if (drawing || !interactive) return
		map.getCanvas().style.cursor = shapeAt(e.point) ? 'pointer' : ''
	})

	function paintShapes() {
		if (!styleReady) return
		const shapes = [...entries.values()].flatMap(({ data }) =>
			data.shape ? shapeFeature(data.id, data.shape, data.id === selected) : [],
		)
		if (drawing) {
			// Where the markers are now, also in the middle of a drag.
			const points = corners.map((c) => drawnPoint(c.getLngLat()))
			shapes.push(...shapeFeature('drawing', { kind: drawing.kind, points }, false))
		}
		map.getSource<GeoJSONSource>(SHAPE_SOURCE)?.setData({
			type: 'FeatureCollection',
			features: shapes,
		})
	}

	function fit(animate = false) {
		const points: MapPoint[] = [...entries.values()].flatMap(({ data }) => [
			data,
			...(data.shape?.points ?? []),
		])
		if (drawing) points.push(...drawing.points)
		const at = picker?.getLngLat()
		if (at) points.push(at)
		if (!points.length) return
		fitPoints(points, animate)
	}

	function fitPoints(points: MapPoint[], animate: boolean) {
		fitPending = false
		const bounds = new LngLatBounds()
		for (const p of points) bounds.extend([p.lng, p.lat])
		const padding = Math.min(56, container.clientWidth / 6, container.clientHeight / 6)
		// The buttons sit on the right: keep pins out from under them.
		const right = interactive && container.clientWidth > 320 ? padding + 40 : padding
		const bottom = options.parts ? padding + 28 : padding
		// Pins stand above their point.
		const top = padding + HEAD_OFFSET
		map.fitBounds(bounds, {
			padding: { top, bottom, left: padding, right },
			maxZoom: options.parts ? UNCLUSTERED_ZOOM : 14,
			...(animate ? {} : { duration: 0 }),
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
			interactive && !options.parts && zoom < UNCLUSTERED_ZOOM
				? cluster(rest, zoom, CLUSTER_RADIUS)
				: rest.map((d) => [d])
		const alone = new Set(clustered.filter((g) => g.length === 1).map((g) => g[0]?.id))
		for (const [id, entry] of entries) {
			if (id === selected || alone.has(id)) entry.marker.addTo(map)
			else entry.marker.remove()
		}
		for (const group of clustered) {
			if (group.length < 2) continue
			const gone = group.every((d) => d.gone)
			const unconfirmed = group.filter((d) => d.unconfirmed).length
			// Amber only when nothing in it is confirmed; otherwise just the badge.
			const check = unconfirmed === group.length ? ' unconfirmed' : ' some-unconfirmed'
			const state = `${gone ? ' gone' : ''}${unconfirmed ? check : ''}`
			const { el, dot } = markerElement(true, `map-cluster${state}`)
			const count = group.length
			dot.textContent = String(count)
			el.setAttribute(
				'aria-label',
				unconfirmed
					? m.map_cluster_unconfirmed({ count, unconfirmed })
					: m.map_cluster({ count }),
			)
			const bounds = new LngLatBounds()
			for (const p of group) bounds.extend([p.lng, p.lat])
			el.addEventListener('click', () => {
				map.fitBounds(bounds, {
					padding: 64,
					maxZoom: UNCLUSTERED_ZOOM,
					// A short direct zoom: the default flight takes seconds and crawls at the end.
					linear: true,
					duration: 400,
					easing: (t) => 1 - (1 - t) ** 1.5,
				})
			})
			// Level with the heads of the pins, so that the two keep their distance.
			const marker = new Marker({ element: el, offset: [0, -HEAD_OFFSET] })
			groups.push(marker.setLngLat(bounds.getCenter()).addTo(map))
		}
		layoutNames()
	}
	map.on('zoomend', layout)

	/** Shows the selected name, and close up all others that cover nothing. */
	function layoutNames() {
		if (!interactive) return
		const all = map.getZoom() >= NAMES_ZOOM
		const shown = [...entries.values()].filter((e) => e.el.isConnected)
		const first = shown.find((e) => e.data.id === selected)
		// Measure everything before the first change.
		const candidates = (all ? shown : first ? [first] : [])
			.map((entry) => ({ entry, rect: entry.name.getBoundingClientRect() }))
			.sort((a, b) => Number(b.entry === first) - Number(a.entry === first))
		const taken = candidates.length ? shown.map((e) => e.dot.getBoundingClientRect()) : []
		const named = new Set<Entry>()
		for (const { entry, rect } of candidates) {
			if (entry !== first && taken.some((t) => overlaps(t, rect))) continue
			named.add(entry)
			taken.push(rect)
		}
		for (const entry of entries.values()) entry.el.classList.toggle('named', named.has(entry))
	}
	// Also when a hidden map appears: nothing could be measured before.
	map.on('resize', layoutNames)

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
			if (
				entry &&
				(entry.data.icon !== data.icon || stateClass(entry.data) !== stateClass(data))
			) {
				remove(data.id, entry)
				entry = undefined
			}
			if (!entry) {
				const { el, dot } = markerElement(interactive, stateClass(data))
				const icon = data.icon
				const off = render(
					() => (typeof icon === 'string' ? <Icon name={icon} size={19} /> : icon),
					dot,
				)
				const name = el.appendChild(document.createElement('span'))
				name.className = 'map-name'
				el.addEventListener('click', () => options.onSelect(data.id))
				entry = { data, marker: createMarker(el, data), el, dot, name, off }
				entries.set(data.id, entry)
			}
			entry.data = data
			entry.marker.setLngLat([data.lng, data.lat])
			entry.el.setAttribute('aria-label', markerLabel(data))
			entry.el.title = data.label
			entry.name.textContent = data.label
			paint(entry)
		}
		for (const [id, entry] of entries) if (!seen.has(id)) remove(id, entry)
		if (fitPending) fit()
		layout()
		paintShapes()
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

	const inView = (point: MapPoint) => map.getBounds().contains([point.lng, point.lat])

	/** Highlights a marker; `move` also brings it to the centre, as does being out of view. */
	function select(id: string | undefined, move: boolean) {
		selected = id
		for (const entry of entries.values()) paint(entry)
		layout()
		paintShapes()
		const target = id ? entries.get(id)?.data : undefined
		if (target && (move || (interactive && !inView(target)))) {
			if (target.shape) return fitPoints(target.shape.points, true)
			fitPending = false
			ease(target, 12)
		}
	}

	function setPicker(point: MapPoint | undefined) {
		if (!point) {
			picker?.remove()
			picker = undefined
			return
		}
		if (!picker) {
			const { el, dot } = markerElement(true, 'map-pin map-picker')
			render(() => <Icon name="arrows-move" size={19} />, dot)
			el.setAttribute('aria-label', m.map_picker())
			const marker = new Marker({
				element: el,
				anchor: 'bottom',
				draggable: true,
			}).setLngLat([point.lng, point.lat])
			const report = () => {
				const { lat, lng } = marker.getLngLat().wrap()
				options.onPick({ lat, lng })
			}
			marker.on('dragend', report)
			moveByKeys(map, el, marker, report)
			picker = marker.addTo(map)
		}
		picker.setLngLat([point.lng, point.lat])
		if (fitPending) fit()
	}

	function addCorner(at: MapPoint) {
		const el = document.createElement('button')
		el.type = 'button'
		el.className = 'map-marker map-corner'
		el.appendChild(document.createElement('span')).className = 'map-dot'
		el.setAttribute('aria-label', m.map_corner({ number: corners.length + 1 }))
		const marker = new Marker({ element: el, draggable: true })
			.setLngLat([at.lng, at.lat])
			.addTo(map)
		const report = () => options.onDraw(corners.map((c) => drawnPoint(c.getLngLat())))
		marker.on('drag', paintShapes)
		marker.on('dragend', report)
		moveByKeys(map, el, marker, report)
		corners.push(marker)
	}

	function setDrawing(shape: SiteShape | undefined) {
		drawing = shape
		// Two quick taps are two points.
		if (shape) map.doubleClickZoom.disable()
		else if (interactive) map.doubleClickZoom.enable()
		map.getCanvas().style.cursor = shape ? 'crosshair' : ''
		const points = shape?.points ?? []
		for (const extra of corners.splice(points.length)) extra.remove()
		points.forEach((p, i) => {
			const corner = corners[i]
			if (corner) corner.setLngLat([p.lng, p.lat])
			else addCorner(p)
		})
		paintShapes()
		if (fitPending) fit()
	}

	return {
		setMarkers,
		setDrawing,
		select,
		setPicker,
		/** Shows all points. */
		fitAll: () => fit(true),
		/** Shows all points if none is in view. */
		reveal() {
			if (![...entries.values()].some(({ data }) => inView(data))) fit(true)
		},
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
