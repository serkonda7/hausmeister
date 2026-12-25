// POST /api/v1/sites/:siteId/photos (multipart/form-data: `file`, optional
// `group`), one file per request. Body limit and errors as for item attachments.
import type { BlobStore } from '../attachments/storage'
import { formPhoto, readUploadForm } from '../attachments/upload'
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
	const photo = await uploadSitePhoto(db, ctx, store, {
		siteId,
		group: form.get('group'),
		...(await formPhoto(form)),
	})
	return Response.json({ photo }, { status: 201 })
}
