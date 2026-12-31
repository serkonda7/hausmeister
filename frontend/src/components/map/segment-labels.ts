// The length of each part of a measured line, written along it. Elements instead of a
// symbol layer: that would repeat a label per tile and fade it on every move.
import { type Map as MapLibre, Marker, MercatorCoordinate } from 'maplibre-gl'
import { distanceMeters } from 'shared/src/sites/distance'
import { measureText } from './measure-text'
import type { MapPoint } from './types'

/** About the width of a character, so that nothing has to be measured while dragging. */
const CHAR_WIDTH = 7
/** Room for the points at both ends. */
const ENDS_WIDTH = 16

type Label = {
	marker: Marker
	el: HTMLElement
	text: HTMLElement
	from?: MapPoint
	to?: MapPoint
	/** The line's length in Mercator units, where the whole world is 1 wide. */
	length: number
}

const same = (a: MapPoint | undefined, b: MapPoint) => a?.lat === b.lat && a.lng === b.lng

export function createSegmentLabels(map: MapLibre) {
	const labels: Label[] = []

	/** Hides a label that is longer than its line on the screen. */
	function fitLabel({ el, text, length }: Label) {
		const width = length * 512 * 2 ** map.getZoom()
		const needed = (text.textContent?.length ?? 0) * CHAR_WIDTH + ENDS_WIDTH
		el.classList.toggle('too-long', width < needed)
	}
	const fitAll = () => labels.forEach(fitLabel)
	map.on('zoom', fitAll)

	function add(): Label {
		const el = document.createElement('div')
		el.className = 'map-length'
		const text = el.appendChild(document.createElement('span'))
		const label = { el, text, length: 0, marker: new Marker({ element: el }) }
		labels.push(label)
		return label
	}

	/** Labels the line through `points`; only the parts that changed cost anything. */
	function set(points: readonly MapPoint[]) {
		for (const extra of labels.splice(Math.max(0, points.length - 1))) extra.marker.remove()
		for (let i = 1; i < points.length; i++) {
			const from = points[i - 1]!
			const to = points[i]!
			const label = labels[i - 1] ?? add()
			if (same(label.from, from) && same(label.to, to)) continue
			label.from = from
			label.to = to
			// The middle of the line as drawn, which is straight in Mercator.
			const a = MercatorCoordinate.fromLngLat(from)
			const b = MercatorCoordinate.fromLngLat(to)
			const [x, y] = [b.x - a.x, b.y - a.y]
			label.length = Math.hypot(x, y)
			label.text.textContent = measureText(distanceMeters(from, to))
			// Never upside down.
			const angle = (Math.atan2(y, x) * 180) / Math.PI
			label.marker
				.setRotation(angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle)
				.setLngLat(new MercatorCoordinate((a.x + b.x) / 2, (a.y + b.y) / 2).toLngLat())
				.addTo(map)
			fitLabel(label)
		}
	}

	return { set }
}
