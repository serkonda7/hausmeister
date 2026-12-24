// GET /files/sites/:photoId[?size=thumb]. Authorized through the site: an unknown
// photo and one of an invisible site answer the same 404.
import { eq } from 'drizzle-orm'
import { fileNotFound, serveBlob } from '../attachments/serve'
import type { BlobStore } from '../attachments/storage'
import type { AuthCtx } from '../authz/ctx'
import { loadSiteForCtx } from '../authz/sites'
import type { AppDb } from '../db/client'
import { sitePhotos } from '../db/schema'

export async function serveSitePhoto(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	photoId: string,
): Promise<Response> {
	const photo = db.select().from(sitePhotos).where(eq(sitePhotos.id, photoId)).get()
	if (!photo || !loadSiteForCtx(db, ctx, photo.siteId)) return fileNotFound()
	return serveBlob(store, request, photo)
}
