// POST /api/v1/sites/:siteId/photos (multipart/form-data: `file`, optional
// `group`), one file per request. Body limit and errors as for item attachments.
import { AttachmentError } from '../attachments/errors'
import type { BlobStore } from '../attachments/storage'
import { readUploadForm } from '../attachments/upload'
import type { AuthCtx } from '../authz/ctx'
import { requireSiteForCtx } from '../authz/sites'
import type { AppDb } from '../db/client'
import { uploadSitePhoto } from './photos'

export async function handlePhotoUploadRequest(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	siteId: string,
): Promise<Response> {
	// Permission first: no need to read 25 MB for a caller who may not upload.
	requireSiteForCtx(db, ctx, siteId, 'edit')
	const form = await readUploadForm(request)
	const file = form.get('file')
	if (!(file instanceof Blob)) {
		throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	}
	const photo = await uploadSitePhoto(db, ctx, store, {
		siteId,
		fileName: file instanceof File ? file.name : null,
		group: form.get('group'),
		bytes: await file.bytes(),
	})
	return Response.json({ photo }, { status: 201 })
}
