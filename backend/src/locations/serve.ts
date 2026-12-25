// GET /files/locations/:photoId[?size=thumb]. Authorized through the location:
// an unknown photo and one of an invisible location answer the same 404.
import { eq } from 'drizzle-orm'
import { fileNotFound, serveBlob } from '../attachments/serve'
import type { BlobStore } from '../attachments/storage'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { locationPhotos } from '../db/schema'
import { canSeeLocation, visibleLocationIds } from './visibility'

export async function serveLocationPhoto(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	photoId: string,
): Promise<Response> {
	const photo = db.select().from(locationPhotos).where(eq(locationPhotos.id, photoId)).get()
	if (!photo || !canSeeLocation(visibleLocationIds(db, ctx), photo.locationId))
		return fileNotFound()
	return serveBlob(store, request, photo)
}
