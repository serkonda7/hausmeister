// The GPS position of a JPEG's EXIF block, read from the original file before the
// uploader scales it down (uploads lose all EXIF, on purpose). Small own parser:
// every read is bounds checked, anything odd answers `undefined`.

export type GpsPosition = { lat: number; lng: number }

/** EXIF sits at the start of the file; one segment is at most 64 KiB. */
const HEAD_BYTES = 256 * 1024

const GPS_IFD_POINTER = 0x8825
const ASCII = 2
const LONG = 4
const RATIONAL = 5

export async function readGpsPosition(file: Blob): Promise<GpsPosition | undefined> {
	try {
		return parseJpegGps(new DataView(await file.slice(0, HEAD_BYTES).arrayBuffer()))
	} catch {
		return undefined
	}
}

/** The first photo of several that has a position. */
export async function firstGpsPosition(files: readonly Blob[]) {
	for (const file of files) {
		const position = await readGpsPosition(file)
		if (position) return position
	}
	return undefined
}

export function parseJpegGps(view: DataView): GpsPosition | undefined {
	if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return
	let at = 2
	while (at + 4 <= view.byteLength) {
		if (view.getUint8(at) !== 0xff) return
		const marker = view.getUint8(at + 1)
		// Fill bytes before a marker.
		if (marker === 0xff) {
			at++
			continue
		}
		// Start of the picture data or end of file: no metadata follows.
		if (marker === 0xda || marker === 0xd9) return
		// Markers without a length.
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
			at += 2
			continue
		}
		const length = view.getUint16(at + 2)
		if (length < 2) return
		const start = at + 4
		const end = Math.min(at + 2 + length, view.byteLength)
		if (marker === 0xe1 && isExif(view, start, end)) {
			const tiff = start + 6
			return parseTiff(new DataView(view.buffer, view.byteOffset + tiff, end - tiff))
		}
		at += 2 + length
	}
	return
}

const isExif = (view: DataView, start: number, end: number) =>
	end - start >= 14 && view.getUint32(start) === 0x45786966 && view.getUint16(start + 4) === 0

type Entry = { type: number; count: number; valueAt: number }

function parseTiff(tiff: DataView): GpsPosition | undefined {
	const order = tiff.getUint16(0)
	if (order !== 0x4949 && order !== 0x4d4d) return
	const little = order === 0x4949
	const u16 = (at: number) => tiff.getUint16(at, little)
	const u32 = (at: number) => tiff.getUint32(at, little)
	const inside = (at: number, bytes: number) => at >= 0 && at + bytes <= tiff.byteLength
	if (!inside(0, 8) || u16(2) !== 42) return

	function readIfd(at: number) {
		const entries = new Map<number, Entry>()
		if (!inside(at, 2)) return entries
		const count = u16(at)
		for (let i = 0; i < count; i++) {
			const e = at + 2 + i * 12
			if (!inside(e, 12)) break
			entries.set(u16(e), { type: u16(e + 2), count: u32(e + 4), valueAt: e + 8 })
		}
		return entries
	}

	const pointer = readIfd(u32(4)).get(GPS_IFD_POINTER)
	if (!pointer || pointer.type !== LONG) return
	const gps = readIfd(u32(pointer.valueAt))

	const ref = (tag: number) => {
		const e = gps.get(tag)
		// Two characters fit into the entry itself.
		if (!e || e.type !== ASCII || e.count < 1 || e.count > 4) return
		return String.fromCharCode(tiff.getUint8(e.valueAt)).toUpperCase()
	}
	/** Degrees, minutes, seconds as three fractions. */
	const degrees = (tag: number) => {
		const e = gps.get(tag)
		if (!e || e.type !== RATIONAL || e.count !== 3) return
		const at = u32(e.valueAt)
		if (!inside(at, 24)) return
		let sum = 0
		for (let i = 0; i < 3; i++) {
			const denominator = u32(at + i * 8 + 4)
			// Some cameras write 0/0 for unused parts.
			if (denominator === 0) {
				if (i === 0 || u32(at + i * 8) !== 0) return
				continue
			}
			sum += u32(at + i * 8) / denominator / 60 ** i
		}
		return sum
	}

	const latRef = ref(1)
	const lngRef = ref(3)
	const lat = degrees(2)
	const lng = degrees(4)
	if (lat === undefined || lng === undefined) return
	if ((latRef !== 'N' && latRef !== 'S') || (lngRef !== 'E' && lngRef !== 'W')) return
	// 0/0 is what a camera without a fix writes.
	if (lat > 90 || lng > 180 || (lat === 0 && lng === 0)) return
	return { lat: latRef === 'S' ? -lat : lat, lng: lngRef === 'W' ? -lng : lng }
}
