// Lines and areas drawn for a part of a site, e.g. a railway or the grounds of
// a factory. No ArkType here, like constants.ts.
import { distanceMeters } from './distance'

type Point = { lat: number; lng: number }

export const SITE_SHAPES = ['line', 'area'] as const
export type SiteShapeKind = (typeof SITE_SHAPES)[number]

/** An area's outline is closed: its last point isn't the first one again. */
export type SiteShape = { kind: SiteShapeKind; points: Point[] }

export const SITE_SHAPE_POINTS_MAX = 500
export const SITE_SHAPE_POINTS_MIN: Record<SiteShapeKind, number> = { line: 2, area: 3 }

export function lineMeters(points: readonly Point[]): number {
	let sum = 0
	for (let i = 1; i < points.length; i++) sum += distanceMeters(points[i - 1]!, points[i]!)
	return sum
}

/** On a flat map around the area, which is close enough at the size of a site. */
export function areaSquareMeters(points: readonly Point[]): number {
	const origin = points[0]
	if (!origin) return 0
	const perDegree = (Math.PI / 180) * 6_371_000
	const mid = points.reduce((sum, p) => sum + p.lat, 0) / points.length
	const flat = points.map((p) => ({
		x: (p.lng - origin.lng) * perDegree * Math.cos((mid * Math.PI) / 180),
		y: (p.lat - origin.lat) * perDegree,
	}))
	let twice = 0
	flat.forEach((a, i) => {
		const b = flat[(i + 1) % flat.length]!
		twice += a.x * b.y - b.x * a.y
	})
	return Math.abs(twice) / 2
}

/** Halfway along the line. */
function lineMiddle(points: Point[]): Point {
	let left = lineMeters(points) / 2
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1]!
		const b = points[i]!
		const length = distanceMeters(a, b)
		if (length > 0 && left <= length) {
			const t = left / length
			return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
		}
		left -= length
	}
	return points[0]!
}

/** Inside also when the area is bent: the middle of its widest stretch at half its height. */
function areaMiddle(points: Point[]): Point {
	const lats = points.map((p) => p.lat)
	const lat = (Math.min(...lats) + Math.max(...lats)) / 2
	const crossings: number[] = []
	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length]!
		if (a.lat > lat === b.lat > lat) return
		crossings.push(a.lng + ((lat - a.lat) / (b.lat - a.lat)) * (b.lng - a.lng))
	})
	crossings.sort((a, b) => a - b)
	let best: { width: number; lng: number } | undefined
	for (let i = 1; i < crossings.length; i += 2) {
		const width = crossings[i]! - crossings[i - 1]!
		if (!best || width > best.width) best = { width, lng: crossings[i - 1]! + width / 2 }
	}
	return best ? { lat, lng: best.lng } : lineMiddle(points)
}

/** Where a shape has its number on the map. Needs at least one point. */
export const shapeAnchor = (shape: SiteShape): Point =>
	shape.kind === 'line' ? lineMiddle(shape.points) : areaMiddle(shape.points)
