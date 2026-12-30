// POST /api/v1/type-icons (multipart/form-data: `file`): a custom icon for an item type.
// Every upload, SVG included, is drawn to a small WebP. Uploaded markup is never stored or served.
import { MAX_TYPE_ICON_BYTES } from 'shared/src/item-types/icons'
import { sniffMime } from 'shared/src/mime-sniff'
import sharp from 'sharp'
import { SHARP_INPUT, withSlot } from '../attachments/process'
import { formPhoto, readUploadForm } from '../attachments/upload'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { typeIcons } from '../db/schema'
import { assertMayCreate, ItemTypeError } from './service'

/** Sharp at the largest place an icon is shown (32px) on a 4x screen. */
const EDGE = 128
const RASTER_MIMES: readonly (string | null)[] = ['image/png', 'image/jpeg', 'image/webp']
const RASTER_FORMATS: readonly string[] = ['png', 'jpeg', 'webp']

/** One grey tone on a transparent ground: such an icon can take the text colour. */
function isMonochrome(rgba: Uint8Array) {
	let transparent = 0
	let min = 255
	let max = 0
	for (let i = 0; i < rgba.length; i += 4) {
		const alpha = rgba[i + 3]!
		if (alpha < 16) transparent++
		// Edges are blended; only mostly opaque pixels show the drawn colour.
		if (alpha < 128) continue
		const [r, g, b] = [rgba[i]!, rgba[i + 1]!, rgba[i + 2]!]
		if (Math.max(r, g, b) - Math.min(r, g, b) > 24) return false
		min = Math.min(min, r)
		max = Math.max(max, r)
	}
	return max - min <= 48 && transparent > (EDGE * EDGE) / 50
}

async function drawIcon(bytes: Uint8Array) {
	const raster = RASTER_MIMES.includes(sniffMime(bytes))
	if (!raster && !/<svg[\s>]/i.test(new TextDecoder().decode(bytes)))
		throw new ItemTypeError(415, 'ICON_FILE_INVALID')
	try {
		const meta = await sharp(bytes, SHARP_INPUT).metadata()
		if (raster ? !RASTER_FORMATS.includes(meta.format) : meta.format !== 'svg')
			throw new Error('Unexpected format')
		// Vector drawings are scaled before drawing, so small ones stay sharp.
		const density = raster
			? undefined
			: Math.min(100_000, Math.max(1, (72 * EDGE) / Math.max(meta.width, meta.height)))
		const { data, info } = await sharp(bytes, { ...SHARP_INPUT, density })
			.rotate()
			.resize({
				width: EDGE,
				height: EDGE,
				fit: 'contain',
				background: { r: 0, g: 0, b: 0, alpha: 0 },
			})
			.toColourspace('srgb')
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true })
		const image = await sharp(data, {
			raw: { width: info.width, height: info.height, channels: 4 },
		})
			.webp({ lossless: true })
			.toBuffer()
		return { image, kind: isMonochrome(data) ? 'mono' : 'color' }
	} catch {
		throw new ItemTypeError(422, 'ICON_FILE_INVALID')
	}
}

export async function handleTypeIconUpload(
	db: AppDb,
	ctx: AuthCtx,
	request: Request,
): Promise<Response> {
	assertMayCreate(ctx)
	const { bytes } = await formPhoto(await readUploadForm(request))
	if (bytes.byteLength > MAX_TYPE_ICON_BYTES) throw new ItemTypeError(413, 'ICON_FILE_TOO_LARGE')
	const { image, kind } = await withSlot(() => drawIcon(bytes))
	const hash = new Bun.CryptoHasher('sha256').update(image).digest('hex').slice(0, 32)
	const icon = `upload-${kind}-${hash}`
	db.insert(typeIcons).values({ name: icon, paths: [], image }).onConflictDoNothing().run()
	return Response.json({ icon }, { status: 201 })
}
