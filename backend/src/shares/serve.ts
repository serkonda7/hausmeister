// GET /files/shares/:token/:fileId[?size=thumb]: a photo behind a public link, for visitors without an account.
// Unknown links, locked links and photos of anything else answer the same 404.
import { fileNotFound, serveBlob } from '../attachments/serve'
import type { BlobStore } from '../attachments/storage'
import type { AppDb } from '../db/client'
import { findShare, sharedPhoto } from './service'
import { isUnlocked } from './unlock'

export async function serveSharedPhoto(
	db: AppDb,
	store: BlobStore,
	request: Request,
	token: string,
	photoId: string,
): Promise<Response> {
	const open = findShare(db, token)
	if (!open || !isUnlocked(open.link, request.headers)) return fileNotFound()
	const photo = sharedPhoto(db, open, photoId)
	// The original file name is nobody else's business.
	return photo ? serveBlob(store, request, { ...photo, originalName: null }) : fileNotFound()
}
