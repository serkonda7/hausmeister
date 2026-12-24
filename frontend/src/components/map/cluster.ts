// Groups markers that would overlap at a zoom level. Greedy and in world pixels, so panning never regroups; fine for hundreds of markers.
import type { MapPoint } from './types'

function project(p: MapPoint, zoom: number): [number, number] {
	const size = 512 * 2 ** zoom
	const sin = Math.sin((p.lat * Math.PI) / 180)
	return [
		((p.lng + 180) / 360) * size,
		(0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
	]
}

export function cluster<T extends MapPoint>(points: T[], zoom: number, radius: number): T[][] {
	const groups: { x: number; y: number; items: T[] }[] = []
	for (const p of points) {
		const [x, y] = project(p, zoom)
		const near = groups.find((g) => (g.x - x) ** 2 + (g.y - y) ** 2 < radius ** 2)
		if (near) near.items.push(p)
		else groups.push({ x, y, items: [p] })
	}
	return groups.map((g) => g.items)
}
