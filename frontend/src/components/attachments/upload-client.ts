// Send the original once. The server handles rotation, resizing and encoding.
import type { SerializedAttachment } from 'backend/src/authz/serialize'
import { type AttachmentKind, MAX_FILE_BYTES, uploadUrl } from 'shared/src/attachments/rules'
import { documentUploadUrl, MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { locationPhotoUploadUrl } from 'shared/src/items/constants'
import { sitePhotoUploadUrl } from 'shared/src/sites/constants'
import type { SitePhotoRow } from 'shared/src/sites/types'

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

/** Uploads the file as an item attachment. */
export async function uploadFile(
	itemId: string,
	kind: AttachmentKind,
	file: File,
	onProgress?: (sentFraction: number) => void,
): Promise<UploadResult> {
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

/** Posts one photo, with optional further form fields. */
async function postPhoto<T>(
	url: string,
	file: File,
	fields: Record<string, string>,
	onProgress?: (sentFraction: number) => void,
): Promise<{ ok: true; photo: T } | UploadFailure> {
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
