// Turns uploaded bytes into what gets stored. Decides the type by content only
// (magic bytes, then sharp's own parse must agree), enforces the per-kind
// allow-list and the size limits, and re-encodes every image: auto-rotated,
// scaled to MAX_STORED_EDGE, ALL metadata (EXIF incl. GPS, XMP, IPTC, ICC)
// dropped. The raw upload is never written to disk, so a photo's location
// can never be served. PDFs are stored byte for byte.

import {
	ACCEPTED_MIMES,
	type AttachmentKind,
	isImageMime,
	MAX_FILE_BYTES,
	MAX_INPUT_PIXELS,
	MAX_STORED_EDGE,
	THUMB_EDGE,
} from 'shared/src/attachments/rules'
import { type SniffedMime, sniffMime } from 'shared/src/mime-sniff'
import sharp, { type Metadata, type SharpOptions } from 'sharp'
import { AttachmentError } from './errors'

type StoredMime = 'image/webp' | 'application/pdf'

export type PreparedFile = { mime: StoredMime; data: Uint8Array }

// Bound native image work on the single-core VPS. The same FIFO handles
// uploads and thumbnails, including thumbnails requested directly by a reader.
sharp.concurrency(1)
sharp.cache({ memory: 16 })
const MAX_PARALLEL = 1
let running = 0
const waiting: (() => void)[] = []
export async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
	if (running < MAX_PARALLEL) running++
	else await new Promise<void>((r) => waiting.push(r))
	try {
		return await fn()
	} finally {
		// Hand the slot directly to the oldest waiter.
		const next = waiting.shift()
		if (next) next()
		else running--
	}
}

export const SHARP_INPUT: SharpOptions = {
	limitInputPixels: MAX_INPUT_PIXELS,
	failOn: 'error',
	sequentialRead: true,
	pages: 1, // first frame of an animated GIF/WebP only
}

/** What sharp's parser must report for each sniffed image type (polyglot guard). */
const SHARP_FORMAT: Record<string, string> = {
	'image/jpeg': 'jpeg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'heif',
	'image/heic': 'heif',
}

function decodeError(sniffed: SniffedMime, err: unknown): AttachmentError {
	const msg = err instanceof Error ? err.message : String(err)
	if (/pixel limit/i.test(msg)) return new AttachmentError(422, 'ATTACHMENTS_IMAGE_TOO_LARGE')
	if (sniffed === 'image/heic') return new AttachmentError(415, 'ATTACHMENTS_HEIC_UNSUPPORTED')
	return new AttachmentError(422, 'ATTACHMENTS_IMAGE_INVALID')
}

/** Validates and sanitizes an upload for `kind`. Throws AttachmentError. */
export async function prepareUpload(
	kind: AttachmentKind,
	bytes: Uint8Array,
): Promise<PreparedFile> {
	if (bytes.byteLength === 0) throw new AttachmentError(400, 'ATTACHMENTS_EMPTY')
	if (bytes.byteLength > MAX_FILE_BYTES) throw new AttachmentError(413, 'ATTACHMENTS_TOO_LARGE')
	const sniffed = sniffMime(bytes)
	if (!sniffed || !ACCEPTED_MIMES[kind].includes(sniffed)) {
		throw new AttachmentError(415, 'ATTACHMENTS_TYPE_REJECTED')
	}
	if (sniffed === 'application/pdf') return { mime: 'application/pdf', data: bytes }
	return withSlot(() => sanitizeImage(kind, sniffed, bytes))
}

// Extended WebP can have metadata or alpha chunks before the image. Only
// a top-level VP8 payload identifies a lossy still. Default to lossless for
// VP8L and animation frames. Sharp still validates and sanitizes every input.
function isLossyWebp(bytes: Uint8Array): boolean {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
	for (let offset = 12; offset + 8 <= bytes.length;) {
		const tag = view.getUint32(offset)
		if (tag === 0x56503820) return true // VP8 followed by a space
		if (tag === 0x5650384c || tag === 0x414e4d46) return false // VP8L or ANMF
		const size = view.getUint32(offset + 4, true)
		offset += 8 + size + (size % 2)
	}
	return false
}

async function sanitizeImage(
	kind: AttachmentKind,
	sniffed: SniffedMime,
	bytes: Uint8Array,
): Promise<PreparedFile> {
	let meta: Metadata
	try {
		meta = await sharp(bytes, SHARP_INPUT).metadata()
	} catch (err) {
		throw decodeError(sniffed, err)
	}
	if (meta.format !== SHARP_FORMAT[sniffed]) {
		throw new AttachmentError(422, 'ATTACHMENTS_IMAGE_INVALID')
	}
	if (sniffed === 'image/heic' && meta.compression !== 'av1') {
		// The prebuilt libvips in sharp ships libheif without an HEVC decoder.
		// Probe instead of assuming, so a future build that can decode just works.
		const ok = await sharp(bytes, SHARP_INPUT)
			.resize(8, 8)
			.raw()
			.toBuffer()
			.then(
				() => true,
				() => false,
			)
		if (!ok) throw new AttachmentError(415, 'ATTACHMENTS_HEIC_UNSUPPORTED')
	}
	const w = meta.width ?? 0
	const h = meta.height ?? 0
	if (!w || !h) throw new AttachmentError(422, 'ATTACHMENTS_IMAGE_INVALID')
	if (w * h > MAX_INPUT_PIXELS) throw new AttachmentError(422, 'ATTACHMENTS_IMAGE_TOO_LARGE')

	// Keep the former browser camera-photo limit, now with just one encode.
	const edge =
		kind === 'photo' && sniffed === 'image/jpeg' && bytes.length >= 1_000_000
			? 2560
			: MAX_STORED_EDGE
	const lossless =
		sniffed === 'image/png' ||
		sniffed === 'image/gif' ||
		(sniffed === 'image/webp' ? !isLossyWebp(bytes) : meta.hasAlpha)
	// Lossless refers to the upright, size-limited sRGB pixels. Never copy
	// upload metadata or pass through untrusted WebP containers.
	try {
		const data = await sharp(bytes, SHARP_INPUT)
			.rotate()
			.resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
			.webp(
				lossless
					? { lossless: true, effort: 4 }
					: { quality: 88, effort: 4, smartSubsample: true },
			)
			.toBuffer()
		return { mime: 'image/webp', data }
	} catch (err) {
		throw decodeError(sniffed, err)
	}
}

/** WebP thumbnail of a stored (already sanitized) image. */
export async function makeThumbnail(stored: string | Uint8Array): Promise<Uint8Array> {
	return withSlot(() =>
		sharp(stored, SHARP_INPUT)
			.rotate()
			.resize({
				width: THUMB_EDGE,
				height: THUMB_EDGE,
				fit: 'inside',
				withoutEnlargement: true,
			})
			.webp({ quality: 75 })
			.toBuffer(),
	)
}

export const hasThumbnail = (mime: string) => isImageMime(mime)
