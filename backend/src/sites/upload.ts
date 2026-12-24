// POST /api/v1/sites/:siteId/photos (multipart/form-data: `file`, optional
// `visitId`), one file per request. Body limit and errors as for item attachments.
import { AttachmentError } from '../attachments/errors'
import type { BlobStore } from '../attachments/storage'
import { readUploadForm } from '../attachments/upload'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { requirePhotoTarget, uploadSitePhoto } from './photos'

export async function handlePhotoUploadRequest(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	siteId: string,
): Promise<Response> {
	// Permission first: no need to read 25 MB for a caller who may not upload.
	requirePhotoTarget(db, ctx, siteId, null)
	const form = await readUploadForm(request)
	const file = form.get('file')
	const visitId = form.get('visitId') || null
	if (!(file instanceof Blob) || (visitId !== null && typeof visitId !== 'string')) {
		throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	}
	const photo = await uploadSitePhoto(db, ctx, store, {
		siteId,
		visitId,
		fileName: file instanceof File ? file.name : null,
		bytes: await file.bytes(),
	})
	return Response.json({ photo }, { status: 201 })
}
