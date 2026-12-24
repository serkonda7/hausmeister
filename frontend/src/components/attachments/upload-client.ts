// Browser side of the upload: optional downscaling of camera photos, then one
// XMLHttpRequest per file (fetch has no upload progress).

import type { SerializedAttachment } from 'backend/src/authz/serialize'
import {
	type AttachmentKind,
	CLIENT_JPEG_QUALITY,
	CLIENT_MAX_EDGE,
	MAX_FILE_BYTES,
	uploadUrl,
} from 'shared/src/attachments/rules'

/**
 * Phone photos (often 3–8 MB, 12–50 MP) are scaled to CLIENT_MAX_EDGE and
 * re-encoded as JPEG before they leave the phone: a fraction of the bytes over
 * a slow VPN link, and the EXIF/GPS block never travels. Only JPEGs for the
 * `photo` kind (receipts stay sharp); anything the browser cannot decode, or a
 * result that is not smaller, is uploaded as is. The server sanitizes anyway.
 */
async function downscaleForUpload(file: File, kind: AttachmentKind): Promise<File> {
	if (kind !== 'photo' || file.type !== 'image/jpeg' || file.size < 1_000_000) return file
	if (typeof createImageBitmap !== 'function') return file
	try {
		const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
		const scale = Math.min(1, CLIENT_MAX_EDGE / Math.max(bmp.width, bmp.height))
		const w = Math.round(bmp.width * scale)
		const h = Math.round(bmp.height * scale)
		const canvas = document.createElement('canvas')
		canvas.width = w
		canvas.height = h
		try {
			const g = canvas.getContext('2d', { alpha: false })
			if (!g) return file
			g.drawImage(bmp, 0, 0, w, h)
		} finally {
			bmp.close()
		}
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', CLIENT_JPEG_QUALITY),
		)
		if (!blob || blob.size >= file.size) return file
		return new File([blob], file.name, { type: 'image/jpeg', lastModified: file.lastModified })
	} catch {
		return file
	}
}

export type UploadResult =
	{ ok: true; attachment: SerializedAttachment } | { ok: false; error: Error }

/** Scales the file down where it helps and uploads it. Never throws: network errors come back as an error with the code "NETWORK". */
export async function uploadFile(
	itemId: string,
	kind: AttachmentKind,
	original: File,
	onProgress?: (sentFraction: number) => void,
): Promise<UploadResult> {
	const file = await downscaleForUpload(original, kind)
	if (file.size > MAX_FILE_BYTES) {
		return { ok: false, error: new Error('ATTACHMENTS_TOO_LARGE') }
	}
	return new Promise((resolve) => {
		const xhr = new XMLHttpRequest()
		const fail = (code: string) => resolve({ ok: false, error: new Error(code) })
		xhr.open('POST', uploadUrl(itemId))
		xhr.responseType = 'json'
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) onProgress?.(e.loaded / e.total)
		}
		xhr.upload.onload = () => onProgress?.(1)
		xhr.onload = () => {
			const body = xhr.response as {
				attachment?: SerializedAttachment
				error?: string
			} | null
			if (xhr.status === 201 && body?.attachment) {
				resolve({ ok: true, attachment: body.attachment })
				return
			}
			// The proxy may refuse a large body before the server answers with a code.
			fail(body?.error ?? (xhr.status === 413 ? 'ATTACHMENTS_TOO_LARGE' : 'SERVER'))
		}
		xhr.onerror = () => fail('NETWORK')
		const form = new FormData()
		form.set('kind', kind)
		form.set('file', file, file.name)
		xhr.send(form)
	})
}
