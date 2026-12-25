// The files of a scanned document. Authorized through the bibliography entry: an
// unknown file and one of an invisible entry answer the same 404.
//
//   POST /api/v1/bibliography/:entryId/document?script=…&name=…   the PDF as the body, 201 { document }
//   GET  /files/bibliography/pages/:pageId                        the scan of one page
//   GET  /files/bibliography/documents/:documentId/pdf            the PDF, until it has been reviewed
//   GET  /files/bibliography/figures/:figureId                    a picture cut out of a page
//   GET  /files/bibliography/documents/:documentId/zip            the Markdown file with its figures next to it
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { eq } from 'drizzle-orm'
import { OCR_SCRIPTS } from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { AttachmentError } from '../attachments/errors'
import { contentDisposition, fileNotFound, serveBlob } from '../attachments/serve'
import type { BlobStore } from '../attachments/storage'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { bibliographyFigures, bibliographyPages } from '../db/schema'
import { ItemsError } from '../items/errors'
import { requireDocumentForCtx, requireRoomForDocument, uploadDocument } from './documents'
import { documentFiles } from './folder'
import { zipStream } from './zip'

const scriptSchema = type.enumerated(...OCR_SCRIPTS)

export async function handleDocumentUpload(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	entryId: string,
): Promise<Response> {
	// Permission first: no need to read 100 MB for a caller who may not upload.
	requireRoomForDocument(db, ctx, entryId)
	const query = new URL(request.url).searchParams
	const script = scriptSchema(query.get('script'))
	if (script instanceof type.errors) throw new AttachmentError(400, 'ATTACHMENTS_BAD_REQUEST')
	const document = await uploadDocument(db, ctx, store, {
		entryId,
		script,
		fileName: query.get('name'),
		body: request.body,
	})
	return Response.json({ document }, { status: 201 })
}

/** The document, or undefined when the caller may not know about it. */
function visibleDocument(db: AppDb, ctx: AuthCtx, documentId: string) {
	try {
		return requireDocumentForCtx(db, ctx, documentId)
	} catch (err) {
		if (err instanceof ItemsError && err.status === 404) return undefined
		throw err
	}
}

export async function servePageScan(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	pageId: string,
): Promise<Response> {
	const page = db.select().from(bibliographyPages).where(eq(bibliographyPages.id, pageId)).get()
	if (!page || !visibleDocument(db, ctx, page.documentId)) return fileNotFound()
	return serveBlob(store, request, {
		id: page.id,
		sha256: page.sha256,
		mime: 'image/webp',
		originalName: m.bib_doc_page({ number: page.number }),
	})
}

export async function serveFigure(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	figureId: string,
): Promise<Response> {
	const found = db
		.select({ figure: bibliographyFigures, documentId: bibliographyPages.documentId })
		.from(bibliographyFigures)
		.innerJoin(bibliographyPages, eq(bibliographyPages.id, bibliographyFigures.pageId))
		.where(eq(bibliographyFigures.id, figureId))
		.get()
	if (!found || !visibleDocument(db, ctx, found.documentId)) return fileNotFound()
	const { id, sha256, name } = found.figure
	return serveBlob(store, request, { id, sha256, mime: 'image/webp', originalName: name })
}

export async function serveDocumentPdf(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	request: Request,
	documentId: string,
): Promise<Response> {
	const document = visibleDocument(db, ctx, documentId)?.document
	if (!document?.sha256) return fileNotFound()
	return serveBlob(store, request, {
		id: document.id,
		sha256: document.sha256,
		mime: 'application/pdf',
		originalName: document.originalName,
	})
}

export function serveDocumentZip(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	documentId: string,
): Response {
	const files = visibleDocument(db, ctx, documentId) && documentFiles(db, documentId)
	if (!files) return fileNotFound()
	const { name, markdown, figures } = files
	const body = zipStream([
		{ name: `${name}/${name}.md`, read: () => new TextEncoder().encode(markdown) },
		...figures.map((f) => ({
			name: `${name}/${f.name}`,
			read: () => Bun.file(store.blobPath(f.sha256)).bytes(),
		})),
	])
	return new Response(body, {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': contentDisposition('attachment', `${name}.zip`),
			'Cache-Control': 'private, no-store',
		},
	})
}
