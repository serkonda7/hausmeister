// The app's side of the OCR worker (ocr/src/server.ts).
// The worker sees the same UPLOAD_DIR: files are named by their path below it.
import type { OcrMode, OcrScript } from 'shared/src/bibliography/document'
import { getEnv } from '../env'

/** The worker could not read this file. */
export class UnreadableError extends Error {}
/** The worker does not run or failed itself: the same request may work later. */
export class OcrUnavailableError extends Error {}

async function ask(
	path: string,
	query: Record<string, string>,
	signal: AbortSignal,
	body?: Uint8Array<ArrayBuffer>,
): Promise<Response> {
	const url = `${getEnv().OCR_URL}${path}?${new URLSearchParams(query)}`
	let response: Response
	try {
		response = await fetch(url, { method: body ? 'POST' : 'GET', body, signal })
	} catch (err) {
		throw new OcrUnavailableError(`OCR worker: ${String(err)}`, { cause: err })
	}
	if (response.ok) return response
	const text = (await response.text()).slice(0, 500)
	if (response.status === 422) throw new UnreadableError(text)
	throw new OcrUnavailableError(`OCR worker answered ${response.status}: ${text}`)
}

/** Throws an UnreadableError for a PDF that is damaged or needs a password. */
export async function pdfPageCount(file: string): Promise<number> {
	const response = await ask('/pages', { file }, AbortSignal.timeout(20_000))
	return ((await response.json()) as { pages: number }).pages
}

/** One page as a JPEG picture. */
export async function drawPage(file: string, page: number, signal: AbortSignal) {
	return (await ask('/page', { file, number: String(page) }, signal)).bytes()
}

/** The text of a page with the place of every word, as hOCR (read by ./layout.ts). */
export async function readPage(
	image: Uint8Array<ArrayBuffer>,
	script: OcrScript,
	mode: OcrMode,
	signal: AbortSignal,
): Promise<string> {
	return (await ask('/read', { script, mode }, signal, image)).text()
}
