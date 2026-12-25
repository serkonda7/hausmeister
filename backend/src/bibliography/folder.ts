// A finished document as plain files: the Markdown and, next to it, the figures it
// refers to.
//
//   <UPLOAD_DIR>/documents/ortschronik-<document id>/ortschronik.md
//                                                   /seite-012-1.webp
//
// Written anew by a job after every change; the database stays what counts, so
// edits made to these files are lost. The figures are hard links to their blobs
// and take no extra space. The ZIP download holds the same files.
import {
	copyFileSync,
	linkSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { asc, eq } from 'drizzle-orm'
import type { BlobStore } from '../attachments/storage'
import type { AppDb } from '../db/client'
import {
	bibliography,
	bibliographyDocuments,
	bibliographyFigures,
	bibliographyPages,
} from '../db/schema'
import { documentMarkdown, referencedFiles } from './markdown'

export const FOLDER_JOB = 'bibliography.folder'

/** A file name anyone can type: "Ortschronik Wühlbach, 2. Aufl." becomes ortschronik-wuehlbach-2-aufl. */
const slug = (title: string) =>
	title
		.toLowerCase()
		.replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]!)
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, '-')
		.slice(0, 60)
		.replace(/^-+|-+$/g, '') || 'dokument'

/** Undefined when the document is gone. */
export function documentFiles(db: AppDb, documentId: string) {
	const found = db
		.select({ document: bibliographyDocuments, entry: bibliography })
		.from(bibliographyDocuments)
		.innerJoin(bibliography, eq(bibliography.id, bibliographyDocuments.entryId))
		.where(eq(bibliographyDocuments.id, documentId))
		.get()
	if (!found) return undefined
	const pages = db
		.select({ number: bibliographyPages.number, markdown: bibliographyPages.markdown })
		.from(bibliographyPages)
		.where(eq(bibliographyPages.documentId, documentId))
		.orderBy(asc(bibliographyPages.number))
		.all()
	const markdown = documentMarkdown(found.entry, pages)
	const used = referencedFiles(markdown)
	const figures = db
		.select({ name: bibliographyFigures.name, sha256: bibliographyFigures.sha256 })
		.from(bibliographyFigures)
		.innerJoin(bibliographyPages, eq(bibliographyPages.id, bibliographyFigures.pageId))
		.where(eq(bibliographyPages.documentId, documentId))
		.orderBy(asc(bibliographyFigures.name))
		.all()
		.filter((f) => used.has(f.name))
	return {
		name: slug(found.entry.title),
		complete: pages.length === found.document.pageCount,
		markdown,
		figures,
	}
}

/** Brings the folder in line with the database, or removes it. Synchronous: nothing changes meanwhile. */
export function syncFolder(db: AppDb, store: BlobStore, documentId: string): void {
	const root = join(store.root, 'documents')
	mkdirSync(root, { recursive: true })
	const files = documentFiles(db, documentId)
	const next = join(root, `.new-${documentId}`)
	rmSync(next, { recursive: true, force: true })
	if (files?.complete) {
		mkdirSync(next)
		writeFileSync(join(next, `${files.name}.md`), files.markdown)
		for (const { name, sha256 } of files.figures) {
			const [from, to] = [store.blobPath(sha256), join(next, name)]
			try {
				linkSync(from, to)
			} catch {
				// A file system without hard links.
				copyFileSync(from, to)
			}
		}
	}
	// The name follows the title, the id stays.
	for (const dir of readdirSync(root))
		if (dir.endsWith(`-${documentId}`) && !dir.startsWith('.'))
			rmSync(join(root, dir), { recursive: true, force: true })
	if (files?.complete) renameSync(next, join(root, `${files.name}-${documentId}`))
}
