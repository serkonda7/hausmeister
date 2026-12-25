// POST /api/v1/items/:itemId/attachments (multipart/form-data: `file`, `kind`).
// One file per request, so the uploader can show progress and retry per file.
// The body is read with a hard byte limit before parsing, so an oversize or
// lying Content-Length cannot make the server buffer more than MAX_BODY_BYTES.

import 'shared/src/arktype.config'
import { type } from 'arktype'
import { ATTACHMENT_KINDS, MAX_BODY_BYTES } from 'shared/src/attachments/rules'
import type { AuthCtx } from '../authz/ctx'
import { requireItemForCtx } from '../authz/load'
import type { AppDb } from '../db/client'
import { AttachmentError } from './errors'
import { uploadAttachment } from './service'
import type { BlobStore } from './storage'

const kindSchema = type.enumerated(...ATTACHMENT_KINDS)

const tooLarge = () => new AttachmentError(413, 'ATTACHMENTS_TOO_LARGE')

async function readLimited(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
	const declared = Number(request.headers.get('Content-Length') ?? 'NaN')
	if (Number.isFinite(declared) && declared > limit) throw tooLarge()
	if (!request.body) return new Uint8Array()
	const reader = request.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		total += value.byteLength
		if (total > limit) {
			await reader.cancel().catch(() => {})
			throw tooLarge()
		}
		chunks.push(value)
	}
	return Bun.concatArrayBuffers(chunks, total, true)
}

/** The multipart body of an upload, read with the hard byte limit. */
export async function readUploadForm(request: Request): Promise<FormData> {
	const contentType = request.headers.get('Content-Type') ?? ''
	if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
		throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	}
	const body = await readLimited(request, MAX_BODY_BYTES)
	try {
		return await new Response(body, { headers: { 'Content-Type': contentType } }).formData()
	} catch {
		throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	}
}

/** The `file` part of a one-photo upload form (site and location photos). */
export async function formPhoto(form: FormData) {
	const file = form.get('file')
	if (!(file instanceof Blob)) throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	return { fileName: file instanceof File ? file.name : null, bytes: await file.bytes() }
}

export async function handleUploadRequest(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	itemId: string,
): Promise<Response> {
	// Permission first: no need to read 25 MB for a caller who may not upload.
	requireItemForCtx(db, ctx, itemId, 'edit')
	const form = await readUploadForm(request)
	const kind = kindSchema(form.get('kind'))
	const file = form.get('file')
	if (kind instanceof type.errors || !(file instanceof Blob)) {
		throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	}
	// The client's file name is kept for display only; its Content-Type is ignored.
	const attachment = await uploadAttachment(db, ctx, store, {
		itemId,
		kind,
		fileName: file instanceof File ? file.name : null,
		bytes: await file.bytes(),
	})
	return Response.json({ attachment }, { status: 201 })
}
