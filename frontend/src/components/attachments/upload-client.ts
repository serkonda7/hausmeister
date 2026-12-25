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
import { documentUploadUrl, MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { locationPhotoUploadUrl } from 'shared/src/items/constants'
import { sitePhotoUploadUrl } from 'shared/src/sites/constants'
import type { SitePhotoRow } from 'shared/src/sites/types'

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

export type UploadFailure = { ok: false; error: Error }
export type UploadResult = { ok: true; attachment: SerializedAttachment } | UploadFailure

/** POSTs one multipart form, or a file as it is. Never throws: network errors come back as an error with the code "NETWORK". */
function postForm<T>(
	url: string,
	form: FormData | File,
	key: string,
	onProgress?: (sentFraction: number) => void,
): Promise<{ ok: true; value: T } | UploadFailure> {
	return new Promise((resolve) => {
		const xhr = new XMLHttpRequest()
		const fail = (code: string) => resolve({ ok: false, error: new Error(code) })
		xhr.open('POST', url)
		xhr.responseType = 'json'
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) onProgress?.(e.loaded / e.total)
		}
		xhr.upload.onload = () => onProgress?.(1)
		xhr.onload = () => {
			const body = xhr.response as (Record<string, unknown> & { error?: string }) | null
			if (xhr.status === 201 && body?.[key]) {
				resolve({ ok: true, value: body[key] as T })
				return
			}
			// The proxy may refuse a large body before the server answers with a code.
			fail(body?.error ?? (xhr.status === 413 ? 'ATTACHMENTS_TOO_LARGE' : 'SERVER'))
		}
		xhr.onerror = () => fail('NETWORK')
		xhr.send(form)
	})
}

/** Scales the file down where it helps and uploads it as an item attachment. */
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
	const form = new FormData()
	form.set('kind', kind)
	form.set('file', file, file.name)
	const r = await postForm<SerializedAttachment>(
		uploadUrl(itemId),
		form,
		'attachment',
		onProgress,
	)
	return r.ok ? { ok: true, attachment: r.value } : r
}

/** Downscales and posts one photo, with optional further form fields. */
async function postPhoto<T>(
	url: string,
	original: File,
	fields: Record<string, string>,
	onProgress?: (sentFraction: number) => void,
): Promise<{ ok: true; photo: T } | UploadFailure> {
	const file = await downscaleForUpload(original, 'photo')
	if (file.size > MAX_FILE_BYTES) {
		return { ok: false, error: new Error('ATTACHMENTS_TOO_LARGE') }
	}
	const form = new FormData()
	form.set('file', file, file.name)
	for (const [name, value] of Object.entries(fields)) form.set(name, value)
	const r = await postForm<T>(url, form, 'photo', onProgress)
	return r.ok ? { ok: true, photo: r.value } : r
}

/** The same for a photo of a historic site. */
export function uploadSitePhoto(
	siteId: string,
	original: File,
	group: string,
	onProgress?: (sentFraction: number) => void,
) {
	const fields: Record<string, string> = group ? { group } : {}
	return postPhoto<SitePhotoRow>(sitePhotoUploadUrl(siteId), original, fields, onProgress)
}

/** The scanned PDF of a bibliography entry. */
export async function uploadDocument(
	entryId: string,
	script: OcrScript,
	file: File,
	onProgress?: (sentFraction: number) => void,
): Promise<{ ok: true } | UploadFailure> {
	if (file.size > MAX_PDF_BYTES)
		return { ok: false, error: new Error('ATTACHMENTS_PDF_TOO_LARGE') }
	return postForm(documentUploadUrl(entryId, script, file.name), file, 'document', onProgress)
}

/** And of a location. */
export function uploadLocationPhoto(
	locationId: string,
	original: File,
	onProgress?: (sentFraction: number) => void,
) {
	return postPhoto<{ id: string }>(locationPhotoUploadUrl(locationId), original, {}, onProgress)
}
