// Reads the pins of a KML or KMZ file, the export formats of Google My Maps and
// Google Earth. The rows go through the same check as the pasted JSON.
import { foldSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import {
	SITE_ARTICLE_MAX,
	SITE_IMPORT_MAX,
	SITE_NAME_MAX,
	SITE_SUMMARY_MAX,
	type SiteCategory,
} from 'shared/src/sites/constants'
import { type ImportResult, type ImportRow, readRow } from './import-parse'

/** Of the file and of the KML unpacked from it. */
const MAX_BYTES = 20 * 1024 * 1024

/** Tried in order on the name without accents; the first match wins. */
const CATEGORY_WORDS: readonly (readonly [SiteCategory, RegExp])[] = [
	['mill', /muhle\b|\bmill\b/],
	['military', /bunker|kaserne|munition|militar|\bflak|barracks/],
	['railway', /bahnhof|eisenbahn|bahnstrecke|zugfriedhof|viadukt|stellwerk|lokschuppen|railway/],
	['mining', /bergwerk|\bzeche|stollen|schacht|steinbruch|\bmine\b/],
	['castle', /\bburg\b|burgruine|schloss|festung|\bcastle\b/],
	['religious', /kirche\b|kapelle|\bkloster\b|friedhof|\bchurch\b|\bchapel\b/],
	['industry', /fabrik|werk\b|ziegelei|giesserei|spinnerei|zwirnerei|brauerei|\bfactory\b/],
	['monument', /denkmal|pyramide/],
	[
		'building',
		/haus|hauser|villa|hotel|gasthof|pension|schule|sanatorium|erholungsheim|restaurant|diskothek|lager\b|geschaft|zentrum|tankstelle|freibad|turm\b|\bhouse\b|hospital/,
	],
]

export function guessCategory(name: string): SiteCategory {
	const text = foldSearchText(name)
	return CATEGORY_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'other'
}

/** The first .kml file of a KMZ (a zip archive); undefined when there is none. */
async function unpackKml(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array | undefined> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	// The end record is last, before a comment of up to 64 KB.
	let end = bytes.length - 22
	const stop = Math.max(0, end - 0xffff)
	while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--
	if (end < stop) return undefined
	const count = view.getUint16(end + 10, true)
	let at = view.getUint32(end + 16, true)
	for (let i = 0; i < count && view.getUint32(at, true) === 0x02014b50; i++) {
		const method = view.getUint16(at + 10, true)
		const size = view.getUint32(at + 20, true)
		const nameLength = view.getUint16(at + 28, true)
		const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
		if (name.toLowerCase().endsWith('.kml')) {
			const local = view.getUint32(at + 42, true)
			const start =
				local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
			const data = bytes.subarray(start, start + size)
			if (method === 0) return data
			return method === 8 ? inflate(data) : undefined
		}
		at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
	}
	return undefined
}

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
	const reader = new Blob([data])
		.stream()
		.pipeThrough(new DecompressionStream('deflate-raw'))
		.getReader()
	const parts: Uint8Array<ArrayBuffer>[] = []
	let total = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		total += value.length
		if (total > MAX_BYTES) {
			await reader.cancel()
			throw new Error('KML too large')
		}
		parts.push(value)
	}
	return new Uint8Array(await new Blob(parts).arrayBuffer())
}

const childText = (el: Element, name: string) =>
	[...el.children].find((c) => c.localName === name)?.textContent.trim() ?? ''

/** Descriptions are HTML; the parsed document is inert and only its text is used. */
function plainText(html: string): string {
	const spaced = html.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '$&\n')
	const { body } = new DOMParser().parseFromString(spaced, 'text/html')
	for (const el of body.querySelectorAll('script, style')) el.remove()
	return body.textContent
		.replace(/[^\S\n]+/g, ' ')
		.replace(/ ?\n\s*/g, '\n')
		.trim()
}

/** KML writes "lng,lat[,height]". */
function pointOf(placemark: Element) {
	const point = placemark.getElementsByTagNameNS('*', 'Point')[0]
	const [lng, lat] = (point ? childText(point, 'coordinates') : '').split(',')
	return lng?.trim() && lat?.trim() ? { lat: Number(lat), lng: Number(lng) } : undefined
}

function readPlacemark(placemark: Element, index: number, mapName: string): ImportRow {
	const name = childText(placemark, 'name').slice(0, SITE_NAME_MAX)
	const point = pointOf(placemark)
	if (!point) {
		return {
			id: String(index),
			name: name || m.siteimport_unnamed({ number: index + 1 }),
			errors: [m.siteimport_no_point()],
		}
	}
	const from = mapName && m.siteimport_from_map({ name: mapName })
	const text = plainText(childText(placemark, 'description'))
	const summary = [text, from].filter(Boolean).join('\n')
	const fits = summary.length <= SITE_SUMMARY_MAX
	return readRow(
		{
			name: name || m.siteimport_unnamed({ number: index + 1 }),
			category: guessCategory(name),
			...point,
			summary: fits ? summary : from,
			article: fits ? '' : text.slice(0, SITE_ARTICLE_MAX),
		},
		index,
	)
}

function parseKml(text: string): ImportResult {
	const doc = new DOMParser().parseFromString(text, 'application/xml')
	if (doc.getElementsByTagName('parsererror').length) return { error: m.siteimport_error_file() }
	const placemarks = [...doc.getElementsByTagNameNS('*', 'Placemark')]
	if (!placemarks.length) {
		// "Keep data up to date" exports only a link to the map.
		const link = doc.getElementsByTagNameNS('*', 'NetworkLink').length
		return { error: link ? m.siteimport_error_link() : m.siteimport_error_no_pins() }
	}
	if (placemarks.length > SITE_IMPORT_MAX) {
		return {
			error: m.siteimport_error_too_many({ count: placemarks.length, max: SITE_IMPORT_MAX }),
		}
	}
	const root = doc.getElementsByTagNameNS('*', 'Document')[0]
	const mapName = root ? childText(root, 'name').slice(0, 100) : ''
	return { rows: placemarks.map((p, i) => readPlacemark(p, i, mapName)) }
}

export async function readMapFile(file: File): Promise<ImportResult> {
	if (file.size > MAX_BYTES) return { error: m.siteimport_error_file_size() }
	try {
		const bytes = new Uint8Array(await file.arrayBuffer())
		// Zip archives start with "PK", whatever the file is called.
		const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
		const kml = zipped ? await unpackKml(bytes) : bytes
		return kml ? parseKml(new TextDecoder().decode(kml)) : { error: m.siteimport_error_file() }
	} catch (err) {
		console.warn('[import]', err)
		return { error: m.siteimport_error_file() }
	}
}
