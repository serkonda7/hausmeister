// Disk space of the blob store, for the admin status page.
import { stat } from 'node:fs/promises'
import type { AppDb } from '../db/client'
import { bibliographyDocuments, bibliographyFigures, bibliographyPages } from '../db/schema'
import type { BlobStore } from './storage'

export type StorageUsage = {
	/** Everything under UPLOAD_DIR, with thumbnails and unfinished uploads. */
	totalBytes: number
	/** The part of it that belongs to scanned documents: PDFs, page scans and figures. */
	documentBytes: number
}

const MAX_AGE_MS = 24 * 60 * 60 * 1000
const allFiles = new Bun.Glob('**/*')

let cached: { usage: StorageUsage; at: number } | undefined

/** Measured at most once a day (and again after a restart): it looks at every file, and the status page asks every few seconds. */
export async function storageUsage(db: AppDb, store: BlobStore): Promise<StorageUsage> {
	if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached.usage
	const usage = await measure(db, store)
	cached = { usage, at: Date.now() }
	return usage
}

async function measure(db: AppDb, store: BlobStore): Promise<StorageUsage> {
	const documentHashes = new Set(
		[bibliographyDocuments, bibliographyPages, bibliographyFigures].flatMap((t) =>
			db
				.selectDistinct({ sha256: t.sha256 })
				.from(t)
				.all()
				.map((r) => r.sha256),
		),
	)
	const usage = { totalBytes: 0, documentBytes: 0 }
	try {
		for await (const path of allFiles.scan({ cwd: store.root, absolute: true, dot: true })) {
			const bytes = await fileSize(path)
			usage.totalBytes += bytes
			const sha256 = path.slice(path.lastIndexOf('/') + 1).replace(/\.webp$/, '')
			if (documentHashes.has(sha256)) usage.documentBytes += bytes
		}
	} catch (err) {
		// The store creates its directory lazily on the first write.
		if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
	}
	return usage
}

/** 0 for a file removed since it was listed. */
async function fileSize(path: string): Promise<number> {
	try {
		return (await stat(path)).size
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
		return 0
	}
}
