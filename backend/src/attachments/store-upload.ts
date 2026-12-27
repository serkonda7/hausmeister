// The one way an uploaded file reaches the disk and gets its row: item attachments,
// site photos and location photos.
import { type AttachmentKind, isImageMime } from 'shared/src/attachments/rules'
import type { AppDb, DbOrTx } from '../db/client'
import { enqueueJob } from '../jobs/queue'
import { kickJobWorker } from '../jobs/worker'
import { THUMB_JOB } from './gc'
import { type PreparedFile, prepareUpload } from './process'
import type { BlobStore } from './storage'

/** The columns every table of stored files has. */
type StoredFile = { sha256: string; mime: PreparedFile['mime']; bytes: number }

/**
 * Validates, sanitizes and stores one file, inserts its row and queues the thumbnail.
 * Inline: type check, image re-encode (rotate + strip metadata; it must happen
 * before anything touches disk) and the atomic write. Queued: the thumbnail.
 */
export async function storeUpload<Row>(
	db: AppDb,
	store: BlobStore,
	upload: {
		kind: AttachmentKind
		bytes: Uint8Array
		/** Throws when the caller may not add the file. Called before and after the slow part. */
		authorize: () => void
		insert: (tx: DbOrTx, file: StoredFile) => Row
	},
): Promise<Row> {
	upload.authorize()
	const { data, mime } = await prepareUpload(upload.kind, upload.bytes)
	const sha256 = await store.put(data)

	// From here on synchronous: the rights are checked again (they may have changed
	// while sharp ran), and blob + row are made consistent in one tick (gc.ts).
	upload.authorize()
	store.ensureBlobSync(sha256, data)
	const row = db.transaction((tx) => {
		const inserted = upload.insert(tx, { sha256, mime, bytes: data.byteLength })
		if (isImageMime(mime) && !store.hasThumb(sha256)) enqueueJob(tx, THUMB_JOB, { sha256 })
		return inserted
	})
	kickJobWorker()
	return row
}
