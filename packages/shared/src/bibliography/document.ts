// The scanned copy of a bibliography entry, read into Markdown page by page
// (backend/src/bibliography/documents.ts). No ArkType here: client and server use it.
import type { CitedWork } from './citation'

/** The type a work is set in: decides how the text recognition reads it. */
export const OCR_SCRIPTS = ['roman', 'fraktur'] as const
export type OcrScript = (typeof OCR_SCRIPTS)[number]

/**
 * How the text recognition looks for text:
 *   blocks  finds pictures and columns of text, but tears tables apart and drops lone numbers
 *   rows    reads across the page, so that the rows of tables and contents stay whole
 */
export const OCR_MODES = ['blocks', 'rows'] as const
export type OcrMode = (typeof OCR_MODES)[number]

export const MAX_PDF_BYTES = 100_000_000
export const MAX_PDF_PAGES = 1000
export const MAX_PAGE_MARKDOWN = 50_000

/**
 *   waiting   its turn comes when the documents before it are read, some pages may be there already
 *   running   its pages are being read, one document at a time
 *   failed    reading stopped at a page, it can be started again
 *   ready     all pages read
 */
export type DocumentStatus = 'waiting' | 'running' | 'failed' | 'ready'

export type DocumentSummary = {
	id: string
	status: DocumentStatus
	pageCount: number
	pagesDone: number
	/** The PDF is still there. Someone deletes it when it is no longer needed. */
	hasPdf: boolean
	/** SHA-256 of the PDF, also after it is deleted. Null if it was deleted before checksums were kept. */
	pdfSha256: string | null
}

export type DocumentPageRow = {
	id: string
	number: number
	version: number
	/** Size of the scan in pixels. */
	width: number
	height: number
	markdown: string
	/** The place of its words is known (`rpc.bibliography.pageWords`). Not on pages read before positions were kept. */
	hasWords: boolean
	/** The pictures on it, by the name the Markdown refers to: `![](seite-012-1.webp)`. */
	figures: { id: string; name: string }[]
}

export type EntryDocument = {
	entry: CitedWork & { url: string | null; id: string; canEdit: boolean }
	/** Null while the entry has no scanned copy. Its `canEdit` is stricter than the entry's. */
	document: (DocumentSummary & { canEdit: boolean; pages: DocumentPageRow[] }) | null
}

/** The pages of one scanned document that contain all words of a search, best first. */
export type PageHits = {
	entry: CitedWork & { url: string | null; id: string }
	/** Matching pages of the document; `pages` may hold fewer. */
	total: number
	pages: { id: string; number: number; snippet: SnippetPart[] }[]
}
export type SnippetPart = { text: string; hit: boolean }

/** Matching pages shown per document, until someone asks for all of one. */
export const HITS_PER_DOCUMENT = 3
export const MAX_HITS_PER_DOCUMENT = 200
export const MAX_HIT_DOCUMENTS = 20

/** The entry's link opened at a page, if it is a PDF. `number` counts from 1 in the PDF, like ours. */
export function originalPageUrl(link: string | null, number: number): string | undefined {
	const url = link ? URL.parse(link) : null
	if (!url || !/\.pdf$/i.test(url.pathname)) return
	// The Wayback Machine shows PDFs in a frame, which loses the page. `if_` asks for the file itself.
	if (url.hostname === 'web.archive.org')
		url.pathname = url.pathname.replace(/^(\/web\/\d+)\//, '$1if_/')
	url.hash = `page=${number}`
	return url.href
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
