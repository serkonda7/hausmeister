// The scanned copy of a bibliography entry, read into Markdown page by page
// (backend/src/bibliography/documents.ts). No ArkType here: client and server use it.
import type { CitedWork } from './citation'

/** The type a work is set in: decides how the text recognition reads it. */
export const OCR_SCRIPTS = ['roman', 'fraktur'] as const
export type OcrScript = (typeof OCR_SCRIPTS)[number]

export const MAX_PDF_BYTES = 100_000_000
export const MAX_PDF_PAGES = 1000
export const MAX_PAGE_MARKDOWN = 50_000

/**
 *   waiting   its turn comes when the documents before it are read, some pages may be there already
 *   running   its pages are being read, one document at a time
 *   failed    reading stopped at a page, it can be started again
 *   ready     all pages read, the PDF is kept until someone has checked them
 *   reviewed  the review is finished and the PDF gone; single pages may still be unchecked
 */
export type DocumentStatus = 'waiting' | 'running' | 'failed' | 'ready' | 'reviewed'

export type DocumentSummary = {
	id: string
	status: DocumentStatus
	pageCount: number
	pagesDone: number
	pagesChecked: number
}

export const allPagesChecked = (d: DocumentSummary): boolean => d.pagesChecked >= d.pageCount

export type DocumentPageRow = {
	id: string
	number: number
	version: number
	/** Size of the scan in pixels. */
	width: number
	height: number
	markdown: string
	/** Someone compared the text with the scan. */
	checked: boolean
	/** The pictures on it, by the name the Markdown refers to: `![](seite-012-1.webp)`. */
	figures: { id: string; name: string }[]
}

export type EntryDocument = {
	entry: CitedWork & { id: string; canEdit: boolean }
	/** Null while the entry has no scanned copy. Its `canEdit` is stricter than the entry's. */
	document: (DocumentSummary & { canEdit: boolean; pages: DocumentPageRow[] }) | null
}

const base = '/files/bibliography'
export const pageScanUrl = (pageId: string) => `${base}/pages/${encodeURIComponent(pageId)}`
export const figureUrl = (figureId: string) => `${base}/figures/${encodeURIComponent(figureId)}`
export const documentPdfUrl = (documentId: string) =>
	`${base}/documents/${encodeURIComponent(documentId)}/pdf`
export const documentZipUrl = (documentId: string) =>
	`${base}/documents/${encodeURIComponent(documentId)}/zip`

/** POST with the PDF itself as the body. */
export const documentUploadUrl = (entryId: string, script: OcrScript, fileName: string) =>
	`/api/v1/bibliography/${encodeURIComponent(entryId)}/document?${new URLSearchParams({ script, name: fileName })}`
