// The scanned copy of a bibliography entry. An uploaded PDF is read page by page
// in the background: every page becomes a row with its Markdown, the figures cut
// out of it, and a picture of the whole scan. The picture is what people read; the text makes it
// searchable, and the place of every word lets it be marked and selected on the picture.
// The PDF stays until someone deletes it. The finished
// document also lies on disk as plain files: ./folder.ts.
// Who may do what: authz/bibliography.ts.
//
// The OCR worker, a service of its own, opens the PDF (./ocr.ts).
// One job reads one page and queues the next in the same place in line, so one
// document is read to its end before the next starts, in upload order. Other
// kinds of jobs go first: a long book never holds them up. A restart continues
// at the page it interrupted.
import { relative } from 'node:path'
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import { cleanFileName } from 'shared/src/attachments/rules'
import {
	type DocumentStatus,
	type DocumentSummary,
	type EntryDocument,
	MAX_PDF_BYTES,
	MAX_PDF_PAGES,
	type OcrScript,
} from 'shared/src/bibliography/document'
import {
	documentIdInput,
	entryIdInput,
	pageWordsInput,
	type UpdatePageInput,
	updatePageInput,
} from 'shared/src/bibliography/inputs'
import type { PlacedLine } from 'shared/src/bibliography/words'
import { sniffMime } from 'shared/src/mime-sniff'
import sharp from 'sharp'
import { AttachmentError } from '../attachments/errors'
import { enqueueBlobGc } from '../attachments/gc'
import type { BlobStore } from '../attachments/storage'
import { canEditDocument, canEditEntry, requireEntryForCtx } from '../authz/bibliography'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import {
	type BibliographyDocument,
	bibliographyDocuments,
	bibliographyFigures,
	bibliographyPages,
	jobs,
} from '../db/schema'
import { conflict, ItemsError, parseInput } from '../items/errors'
import { enqueueJob } from '../jobs/queue'
import { kickJobWorker } from '../jobs/worker'
import { FOLDER_JOB } from './folder'
import { CELL, findFigures, hasTextColumns, parseHocr } from './layout'
import { pageMarkdown, readableText, wordPositions } from './markdown'
import { drawPage, OcrUnavailableError, pdfPageCount, readPage, UnreadableError } from './ocr'
import { indexPages, removePagesFromIndex } from './page-index'
import { placeWords } from './place-words'

export const OCR_JOB = 'bibliography.ocr'

/** Long edge of the kept picture of a page: normal print stays readable at a hundred KB or two. */
const KEPT_EDGE = 1600
/** Long edge of a figure: only full-page ones are scaled down at all. */
const FIGURE_EDGE = 2400

/** After any change to a document's text or its entry. Inside the caller's transaction. */
export const enqueueFolder = (tx: DbOrTx, documentId: string) =>
	enqueueJob(tx, FOLDER_JOB, { documentId })

const documentNotFound = () => new ItemsError(404, 'BIBLIOGRAPHY_DOCUMENT_NOT_FOUND')

// --- Reading ----------------------------------------------------------------

const documentOfJob = sql<string>`json_extract(${jobs.payload}, '$.documentId')`

/** Of all documents, or one entry's, by entry id. The caller has checked the entries. */
export function documentSummaries(db: DbOrTx, entryId?: string): Map<string, DocumentSummary> {
	// The whole queue, in the order it is worked off: the first one is being read.
	const queue = db
		.select({ id: documentOfJob })
		.from(jobs)
		.where(and(eq(jobs.kind, OCR_JOB), isNull(jobs.doneAt)))
		.orderBy(asc(jobs.runAt), asc(jobs.id))
		.all()
		.map((j) => j.id)
	const queued = new Set(queue)
	const rows = db
		// Only columns of bibliography_pages_number_idx: any other would read every page with its text.
		.select({
			document: bibliographyDocuments,
			pagesDone: count(bibliographyPages.documentId),
		})
		.from(bibliographyDocuments)
		.leftJoin(bibliographyPages, eq(bibliographyPages.documentId, bibliographyDocuments.id))
		.where(entryId ? eq(bibliographyDocuments.entryId, entryId) : undefined)
		.groupBy(bibliographyDocuments.id)
		.all()
	return new Map(
		rows.map(({ document: d, pagesDone }) => {
			const status: DocumentStatus =
				pagesDone < d.pageCount
					? queued.has(d.id)
						? d.id === queue[0]
							? 'running'
							: 'waiting'
						: 'failed'
					: 'ready'
			return [
				d.entryId,
				{
					id: d.id,
					status,
					pageCount: d.pageCount,
					pagesDone,
					hasPdf: !!d.sha256,
					pdfSha256: d.pdfSha256,
				},
			]
		}),
	)
}

export function getDocument(db: AppDb, ctx: AuthCtx, raw: { id: string }): EntryDocument {
	const input = parseInput(entryIdInput, raw)
	const e = requireEntryForCtx(db, ctx, input.id)
	const summary = documentSummaries(db, e.id).get(e.id)
	const row = db
		.select({ createdBy: bibliographyDocuments.createdBy })
		.from(bibliographyDocuments)
		.where(eq(bibliographyDocuments.entryId, e.id))
		.get()
	const figures = db
		.select({
			id: bibliographyFigures.id,
			name: bibliographyFigures.name,
			pageId: bibliographyFigures.pageId,
		})
		.from(bibliographyFigures)
		.innerJoin(bibliographyPages, eq(bibliographyPages.id, bibliographyFigures.pageId))
		.where(eq(bibliographyPages.documentId, summary?.id ?? ''))
		.orderBy(asc(bibliographyFigures.name))
		.all()
	const figuresOf = new Map<string, { id: string; name: string }[]>()
	for (const { pageId, ...figure } of figures) {
		const list = figuresOf.get(pageId)
		if (list) list.push(figure)
		else figuresOf.set(pageId, [figure])
	}
	return {
		entry: {
			id: e.id,
			title: e.title,
			subtitle: e.subtitle,
			author: e.author,
			publisher: e.publisher,
			year: e.year,
			url: e.url,
			canEdit: canEditEntry(db, ctx, e.id),
		},
		document:
			summary && row
				? {
						...summary,
						canEdit: canEditDocument(ctx, e, row),
						pages: db
							.select({
								id: bibliographyPages.id,
								number: bibliographyPages.number,
								version: bibliographyPages.version,
								width: bibliographyPages.width,
								height: bibliographyPages.height,
								markdown: bibliographyPages.markdown,
								hasWords: sql<number>`${bibliographyPages.words} is not null`,
							})
							.from(bibliographyPages)
							.where(eq(bibliographyPages.documentId, summary.id))
							.orderBy(asc(bibliographyPages.number))
							.all()
							.map((p) => ({
								...p,
								hasWords: !!p.hasWords,
								figures: figuresOf.get(p.id) ?? [],
							})),
					}
				: null,
	}
}

/** Where the words of a page's current text are on its scan. Empty when that was not kept. */
export function getPageWords(db: AppDb, ctx: AuthCtx, raw: { id: string }): PlacedLine[] {
	const input = parseInput(pageWordsInput, raw)
	const page = db
		.select({
			documentId: bibliographyPages.documentId,
			markdown: bibliographyPages.markdown,
			words: bibliographyPages.words,
		})
		.from(bibliographyPages)
		.where(eq(bibliographyPages.id, input.id))
		.get()
	if (!page) throw new ItemsError(404, 'BIBLIOGRAPHY_NOT_FOUND')
	requireDocumentForCtx(db, ctx, page.documentId)
	return placeWords(page.words ?? [], page.markdown)
}

/** The document and its entry. 404 when unknown or the entry is invisible, 403 when the document may not be changed. */
export function requireDocumentForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	documentId: string,
	min: 'view' | 'edit' = 'view',
) {
	const document = db
		.select()
		.from(bibliographyDocuments)
		.where(eq(bibliographyDocuments.id, documentId))
		.get()
	if (!document) throw documentNotFound()
	const entry = requireEntryForCtx(db, ctx, document.entryId)
	if (min === 'edit' && !canEditDocument(ctx, entry, document))
		throw new ItemsError(403, 'BIBLIOGRAPHY_FORBIDDEN')
	return { document, entry }
}

// --- Writing ----------------------------------------------------------------

/** Checked before the upload is read, and again before it is stored. */
export function requireRoomForDocument(db: DbOrTx, ctx: AuthCtx, entryId: string) {
	const entry = requireEntryForCtx(db, ctx, entryId, 'edit')
	const existing = db
		.select({ id: bibliographyDocuments.id })
		.from(bibliographyDocuments)
		.where(eq(bibliographyDocuments.entryId, entry.id))
		.get()
	if (existing) throw new ItemsError(409, 'BIBLIOGRAPHY_DOCUMENT_EXISTS')
}

/** Stores the PDF and starts reading it. */
export async function uploadDocument(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	input: {
		entryId: string
		script: OcrScript
		fileName: string | null
		body: ReadableStream<Uint8Array> | null
	},
): Promise<{ id: string }> {
	const received = await store.receive(input.body, MAX_PDF_BYTES)
	if (!received) throw new AttachmentError(413, 'ATTACHMENTS_PDF_TOO_LARGE')
	try {
		if (!received.bytes) throw new AttachmentError(400, 'ATTACHMENTS_EMPTY')
		if (sniffMime(await Bun.file(received.path).slice(0, 64).bytes()) !== 'application/pdf')
			throw new AttachmentError(415, 'ATTACHMENTS_PDF_INVALID')
		const pageCount = await pdfPageCount(relative(store.root, received.path)).catch(
			(err: unknown) => {
				if (err instanceof UnreadableError)
					throw new AttachmentError(422, 'ATTACHMENTS_PDF_INVALID')
				if (err instanceof OcrUnavailableError) {
					console.error('[bibliography]', err.message)
					throw new AttachmentError(503, 'ATTACHMENTS_OCR_UNAVAILABLE')
				}
				throw err
			},
		)
		if (pageCount > MAX_PDF_PAGES) throw new AttachmentError(422, 'ATTACHMENTS_PDF_PAGES')

		// Synchronous from here: blob and row become consistent in one tick (attachments/gc.ts).
		requireRoomForDocument(db, ctx, input.entryId)
		received.keepSync()
		const row = db.transaction((tx) => {
			const inserted = tx
				.insert(bibliographyDocuments)
				.values({
					entryId: input.entryId,
					sha256: received.sha256,
					pdfSha256: received.sha256,
					originalName: cleanFileName(input.fileName),
					script: input.script,
					pageCount,
					createdBy: ctx.userId,
				})
				.returning({ id: bibliographyDocuments.id })
				.get()
			enqueueJob(tx, OCR_JOB, { documentId: inserted.id })
			return inserted
		})
		kickJobWorker()
		return row
	} finally {
		received.discardSync()
	}
}

/**
 * Reads the next page that is missing. The job handler (./jobs.ts).
 * `runAt` is the running job's: the job for the page after inherits it.
 */
export async function readNextPage(
	db: AppDb,
	store: BlobStore,
	documentId: string,
	runAt: Date,
	signal: AbortSignal,
): Promise<void> {
	const next = () => {
		const document = db
			.select()
			.from(bibliographyDocuments)
			.where(eq(bibliographyDocuments.id, documentId))
			.get()
		const pages = db
			.select({ n: count() })
			.from(bibliographyPages)
			.where(eq(bibliographyPages.documentId, documentId))
			.get()!.n
		// Pages are read in order, so their count is the last one read.
		return document?.sha256 && pages < document.pageCount
			? { ...document, sha256: document.sha256, page: pages + 1 }
			: undefined
	}
	const todo = next()
	// Deleted meanwhile, or a run whose end was not recorded had already finished.
	if (!todo) return
	const drawn = await drawPage(
		relative(store.root, store.blobPath(todo.sha256)),
		todo.page,
		signal,
	)
	const layout = parseHocr(await readPage(drawn, todo.script, 'blocks', signal))
	// A second reading, as words lost here can never be found. Across columns of text it would mix them up.
	const rows = hasTextColumns(layout)
		? layout
		: parseHocr(await readPage(drawn, todo.script, 'rows', signal))
	const { data: cells, info: size } = await sharp(drawn)
		.greyscale()
		.resize({
			width: Math.ceil(layout.right / CELL),
			height: Math.ceil(layout.bottom / CELL),
			fit: 'fill',
		})
		.raw()
		.toBuffer({ resolveWithObject: true })
	const figures = await Promise.all(
		findFigures(layout, { data: cells, width: size.width, height: size.height }).map(
			async (box, i) => {
				const picture = await sharp(drawn)
					.extract({
						left: box.left,
						top: box.top,
						width: Math.min(box.right, layout.right) - box.left,
						height: Math.min(box.bottom, layout.bottom) - box.top,
					})
					.resize({
						width: FIGURE_EDGE,
						height: FIGURE_EDGE,
						fit: 'inside',
						withoutEnlargement: true,
					})
					.webp({ quality: 80 })
					.toBuffer()
				const page = String(todo.page).padStart(3, '0')
				return { box, name: `seite-${page}-${i + 1}.webp`, data: new Uint8Array(picture) }
			},
		),
	)
	const { data, info } = await sharp(drawn)
		.resize({ width: KEPT_EDGE, height: KEPT_EDGE, fit: 'inside', withoutEnlargement: true })
		.webp({ quality: 60 })
		.toBuffer({ resolveWithObject: true })
	const blobs: { sha256: string; data: Uint8Array }[] = []
	for (const bytes of [new Uint8Array(data), ...figures.map((f) => f.data)])
		blobs.push({ sha256: await store.put(bytes), data: bytes })
	signal.throwIfAborted()
	const text = readableText(rows, figures)

	// Synchronous from here, as in uploadDocument.
	if (next()?.page !== todo.page)
		return enqueueBlobGc(
			db,
			blobs.map((b) => b.sha256),
		)
	for (const b of blobs) store.ensureBlobSync(b.sha256, b.data)
	db.transaction((tx) => {
		const page = tx
			.insert(bibliographyPages)
			.values({
				documentId,
				number: todo.page,
				sha256: blobs[0]!.sha256,
				width: info.width,
				height: info.height,
				markdown: pageMarkdown(text, figures),
				words: wordPositions(layout, text),
			})
			.returning({ id: bibliographyPages.id })
			.get()
		indexPages(tx, [page.id])
		for (const [i, { name }] of figures.entries())
			tx.insert(bibliographyFigures)
				.values({ pageId: page.id, name, sha256: blobs[i + 1]!.sha256 })
				.run()
		if (todo.page < todo.pageCount) enqueueJob(tx, OCR_JOB, { documentId }, { runAt })
		else enqueueFolder(tx, documentId)
	})
}

/** Queues anew after a page failed for good. Does nothing while it is queued or complete. */
export function retryDocument(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(documentIdInput, raw)
	db.transaction((tx) => {
		const { document } = requireDocumentForCtx(tx, ctx, input.id, 'edit')
		if (documentSummaries(tx, document.entryId).get(document.entryId)?.status === 'failed')
			enqueueJob(tx, OCR_JOB, { documentId: document.id })
	})
	kickJobWorker()
}

/** A page the caller may change, as long as its text is still the one they saw. */
function requirePageForEdit(tx: DbOrTx, ctx: AuthCtx, input: { id: string; version: number }) {
	const page = tx
		.select({
			id: bibliographyPages.id,
			documentId: bibliographyPages.documentId,
			version: bibliographyPages.version,
		})
		.from(bibliographyPages)
		.where(eq(bibliographyPages.id, input.id))
		.get()
	if (!page) throw documentNotFound()
	requireDocumentForCtx(tx, ctx, page.documentId, 'edit')
	if (page.version !== input.version) throw conflict()
	return page
}

export function updatePage(db: AppDb, ctx: AuthCtx, raw: UpdatePageInput): void {
	const input = parseInput(updatePageInput, raw)
	db.transaction((tx) => {
		const page = requirePageForEdit(tx, ctx, input)
		tx.update(bibliographyPages)
			.set({ markdown: input.markdown, version: page.version + 1 })
			.where(eq(bibliographyPages.id, page.id))
			.run()
		indexPages(tx, [page.id])
		enqueueFolder(tx, page.documentId)
	})
	kickJobWorker()
}

/** The PDF goes, the pages and their pictures stay. */
export function deletePdf(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(documentIdInput, raw)
	db.transaction((tx) => {
		const { document } = requireDocumentForCtx(tx, ctx, input.id, 'edit')
		if (!document.sha256) return
		const status = documentSummaries(tx, document.entryId).get(document.entryId)?.status
		if (status !== 'ready') throw new ItemsError(409, 'BIBLIOGRAPHY_DOCUMENT_INCOMPLETE')
		tx.update(bibliographyDocuments)
			.set({ sha256: null })
			.where(eq(bibliographyDocuments.id, document.id))
			.run()
		enqueueBlobGc(tx, [document.sha256])
	})
	kickJobWorker()
}

/** Removes an entry's document with its files, if it has one. Inside the caller's transaction. */
export function removeDocument(tx: DbOrTx, entryId: string): void {
	const document: BibliographyDocument | undefined = tx
		.select()
		.from(bibliographyDocuments)
		.where(eq(bibliographyDocuments.entryId, entryId))
		.get()
	if (!document) return
	const files = tx
		.select({ sha256: bibliographyPages.sha256 })
		.from(bibliographyPages)
		.where(eq(bibliographyPages.documentId, document.id))
		.all()
		.map((p) => p.sha256)
	const figures = tx
		.select({ sha256: bibliographyFigures.sha256 })
		.from(bibliographyFigures)
		.innerJoin(bibliographyPages, eq(bibliographyPages.id, bibliographyFigures.pageId))
		.where(eq(bibliographyPages.documentId, document.id))
		.all()
	files.push(...figures.map((f) => f.sha256))
	if (document.sha256) files.push(document.sha256)
	removePagesFromIndex(tx, document.id)
	tx.delete(bibliographyDocuments).where(eq(bibliographyDocuments.id, document.id)).run()
	enqueueBlobGc(tx, files)
	enqueueFolder(tx, document.id)
}

export function deleteDocument(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(documentIdInput, raw)
	db.transaction((tx) => {
		removeDocument(tx, requireDocumentForCtx(tx, ctx, input.id, 'edit').entry.id)
	})
	kickJobWorker()
}
