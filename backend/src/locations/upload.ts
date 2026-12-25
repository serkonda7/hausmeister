// POST /api/v1/locations/:locationId/photos (multipart/form-data: `file`), one
// file per request. Body limit and errors as for item attachments.
import type { BlobStore } from '../attachments/storage'
import { formPhoto, readUploadForm } from '../attachments/upload'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { requireLocationForPhotos, uploadLocationPhoto } from './photos'

export async function handleLocationPhotoUpload(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	locationId: string,
): Promise<Response> {
	// Permission first: no need to read 25 MB for a caller who may not upload.
	requireLocationForPhotos(db, ctx, locationId)
	const form = await readUploadForm(request)
	const photo = await uploadLocationPhoto(db, ctx, store, {
		locationId,
		...(await formPhoto(form)),
	})
	return Response.json({ photo }, { status: 201 })
}
