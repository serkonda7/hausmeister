// Send the original once. The server handles rotation, resizing and encoding.
import type { SerializedAttachment } from 'backend/src/authz/serialize'
import { type AttachmentKind, MAX_FILE_BYTES, uploadUrl } from 'shared/src/attachments/rules'
import { documentUploadUrl, MAX_PDF_BYTES, type OcrScript } from 'shared/src/bibliography/document'
import { MAX_TYPE_ICON_BYTES, TYPE_ICON_UPLOAD_URL } from 'shared/src/item-types/icons'
import { locationPhotoUploadUrl } from 'shared/src/items/constants'
import { sitePhotoUploadUrl } from 'shared/src/sites/constants'

export type UploadFailure = { ok: false; error: Error }
export type UploadResult = { ok: true; attachment: SerializedAttachment } | UploadFailure

/** POSTs one multipart form, or a file as it is. Never throws: network errors come back as an error with the code "NETWORK". */
function postForm<T>(
	url: string,
	form: FormData | File,
	key: string,
	onProgress?: (sentFraction: number) => void,
	signal?: AbortSignal,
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
		xhr.onabort = () => fail('ABORTED')
		signal?.addEventListener('abort', () => xhr.abort(), { once: true })
		xhr.send(form)
	})
}

/** Posts one file with further form fields; `key` is what the server answers it under. */
async function postFile<T>(
	url: string,
	key: 'attachment' | 'photo' | 'icon',
	file: File,
	fields: Record<string, string>,
	onProgress?: (sentFraction: number) => void,
): Promise<{ ok: true; value: T } | UploadFailure> {
	if (file.size > MAX_FILE_BYTES) {
		return { ok: false, error: new Error('ATTACHMENTS_TOO_LARGE') }
	}
	const form = new FormData()
	for (const [name, value] of Object.entries(fields)) form.set(name, value)
	form.set('file', file, file.name)
	return postForm<T>(url, form, key, onProgress)
}

/** Uploads the file as an item attachment. */
export async function uploadFile(
	itemId: string,
	kind: AttachmentKind,
	file: File,
	onProgress?: (sentFraction: number) => void,
): Promise<UploadResult> {
	const url = uploadUrl(itemId)
	const r = await postFile<SerializedAttachment>(url, 'attachment', file, { kind }, onProgress)
	return r.ok ? { ok: true, attachment: r.value } : r
}

/** The same for a photo of a historic site. */
export const uploadSitePhoto = (
	siteId: string,
	file: File,
	group: string,
	onProgress?: (sentFraction: number) => void,
) => postFile(sitePhotoUploadUrl(siteId), 'photo', file, group ? { group } : {}, onProgress)

/** And of a location. */
export const uploadLocationPhoto = (
	locationId: string,
	file: File,
	onProgress?: (sentFraction: number) => void,
) => postFile(locationPhotoUploadUrl(locationId), 'photo', file, {}, onProgress)

/** A custom item type icon; the value is its name. */
export async function uploadTypeIcon(file: File) {
	if (file.size > MAX_TYPE_ICON_BYTES)
		return { ok: false, error: new Error('ICON_FILE_TOO_LARGE') } satisfies UploadFailure
	return postFile<string>(TYPE_ICON_UPLOAD_URL, 'icon', file, {})
}

/** The scanned PDF of a bibliography entry. */
export async function uploadDocument(
	entryId: string,
	script: OcrScript,
	file: File,
	onProgress?: (sentFraction: number) => void,
	signal?: AbortSignal,
): Promise<{ ok: true } | UploadFailure> {
	if (file.size > MAX_PDF_BYTES)
		return { ok: false, error: new Error('ATTACHMENTS_PDF_TOO_LARGE') }
	return postForm(
		documentUploadUrl(entryId, script, file.name),
		file,
		'document',
		onProgress,
		signal,
	)
}
