// Coordinates as people type or paste them: "48.1234, 10.5678",
// "48,1234 10,5678", "N 48.1234 E 10.5678", "48°07'24\"N 10°34'04\"O".

export type Coordinates = { lat: number; lng: number }

const NUMBER = String.raw`[-+]?\d{1,3}(?:[.,]\d+)?`
const HEMISPHERE = '[NSEWO]'

/** One coordinate; `prefix` says on which side its letter stands. */
const coordinate = (n: number, prefix: boolean) => {
	const letter = `(?<h${n}>${HEMISPHERE})`
	const value = String.raw`(?<d${n}>${NUMBER})\s*(?:°\s*(?:(?<m${n}>\d{1,2}(?:[.,]\d+)?)\s*'\s*)?(?:(?<s${n}>\d{1,2}(?:[.,]\d+)?)\s*"\s*)?)?`
	return prefix ? String.raw`(?:${letter}\s*)?${value}` : String.raw`${value}\s*(?:${letter})?`
}
const pattern = (prefix: boolean) =>
	new RegExp(
		String.raw`^${coordinate(1, prefix)}(?<sep>\s*[;/|]\s*|\s*,\s+|\s+,?\s*|,|(?=${HEMISPHERE}))${coordinate(2, prefix)}$`,
	)
const PREFIXED = pattern(true)
const SUFFIXED = pattern(false)

const num = (s: string | undefined) => (s ? Number(s.replace(',', '.')) : 0)

export function parseCoordinates(text: string): Coordinates | undefined {
	const s = text
		.trim()
		.toUpperCase()
		.replace(/[’′]/g, "'")
		.replace(/[”″]|''/g, '"')
		.replace(/−/g, '-')
	const g = (/^[NSEWO]/.test(s) ? PREFIXED : SUFFIXED).exec(s)?.groups
	if (!g) return
	// A bare comma separates only when both numbers use a decimal point: "48,1234,10,5" and "48,12" stay unclear.
	if (g.sep === ',' && !(g.d1!.includes('.') && g.d2!.includes('.'))) return

	const one = (n: 1 | 2) => {
		const degrees = num(g[`d${n}`])
		const minutes = num(g[`m${n}`])
		const seconds = num(g[`s${n}`])
		if (minutes >= 60 || seconds >= 60) return
		const letter = g[`h${n}`]
		const sign = g[`d${n}`]!.startsWith('-') || letter === 'S' || letter === 'W' ? -1 : 1
		return { letter, value: sign * (Math.abs(degrees) + minutes / 60 + seconds / 3600) }
	}
	let first = one(1)
	let second = one(2)
	if (!first || !second || !first.letter !== !second.letter) return
	const isLng = (l: string | undefined) => l === 'E' || l === 'O' || l === 'W'
	if (first.letter) {
		if (isLng(first.letter) === isLng(second.letter)) return
		if (isLng(first.letter)) [first, second] = [second, first]
	}
	if (Math.abs(first.value) > 90 || Math.abs(second.value) > 180) return
	return { lat: first.value, lng: second.value }
}

/**
 * Coordinates typed into a search box. Stricter than a position field: "12 10" or "1/2" are
 * rather part of a name, so both numbers need decimals unless there are degrees or letters.
 */
export function searchedCoordinates(text: string): Coordinates | undefined {
	const clear = /[°NSEWO]/i.test(text) || (text.match(/\d[.,]\d/g)?.length ?? 0) >= 2
	return clear ? parseCoordinates(text) : undefined
}

/** Google Maps directions to a point, from the user's current location. */
export const routeUrl = (to: Coordinates) =>
	`https://www.google.com/maps/dir/?api=1&destination=${to.lat}%2C${to.lng}`

export const formatCoordinates = (p: Coordinates) => `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`

/** Geoportal.de uses longitude first in WGS 84. Layer 21 is the nationwide aerial imagery. */
export function geoportalUrl(point: Coordinates) {
	const center = `${point.lng},${point.lat}`
	return `https://www.geoportal.de/?projection=EPSG:4326&center=${center}&marker=${center}&zoomlevel=12&layerIds=21`
}
