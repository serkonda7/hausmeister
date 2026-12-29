// The OCR worker: a service of its own, so that a hostile or huge PDF is opened
// away from the app, its secrets and its database, and with its own memory limit
// (deploy/compose.yaml). It keeps no state: the app decides what to read and when
// (backend/src/bibliography/documents.ts) and is the only one that can reach it.
//
//   GET  /pages?file=…           { pages }
//   GET  /page?file=…&number=…   the page as a JPEG
//   POST /read?script=…&mode=…   text and layout of the JPEG in the body, as hOCR
//   GET  /health
//
// `file` is a path below UPLOAD_DIR, which the app and the worker share. 422: the
// tools refused the file. A caller that hangs up stops the program at work for it.
import { join, resolve } from 'node:path'
import { OCR_MODES, OCR_SCRIPTS } from 'shared/src/bibliography/document'
import { drawPage, pageCount, readPage, ToolError } from './tools'

const root = resolve(process.env.UPLOAD_DIR || './data/uploads')
/** Below the app's job timeout (5 min). */
const TIMEOUT_MS = 240_000

class BadRequest extends Error {}

/** Only what the app's blob store writes (backend/src/attachments/storage.ts). */
function pdfPath(query: URLSearchParams): string {
	const file = query.get('file') ?? ''
	if (!/^(?:[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{64}|tmp\/[0-9a-f-]{36}\.tmp)$/.test(file))
		throw new BadRequest('file')
	return join(root, file)
}

async function answer(request: Request): Promise<Response> {
	const { pathname, searchParams: query } = new URL(request.url)
	const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)])
	switch (`${request.method} ${pathname}`) {
		case 'GET /health':
			return Response.json({ ok: true })
		case 'GET /pages':
			return Response.json({ pages: await pageCount(pdfPath(query), signal) })
		case 'GET /page': {
			const number = Number(query.get('number'))
			if (!Number.isSafeInteger(number) || number < 1) throw new BadRequest('number')
			return new Response(await drawPage(pdfPath(query), number, signal), {
				headers: { 'Content-Type': 'image/jpeg' },
			})
		}
		case 'POST /read': {
			const script = OCR_SCRIPTS.find((s) => s === query.get('script'))
			if (!script) throw new BadRequest('script')
			const mode = OCR_MODES.find((m) => m === (query.get('mode') ?? 'blocks'))
			if (!mode) throw new BadRequest('mode')
			return new Response(await readPage(await request.bytes(), script, mode, signal), {
				headers: { 'Content-Type': 'text/plain; charset=utf-8' },
			})
		}
		default:
			return new Response('not found', { status: 404 })
	}
}

const server = Bun.serve({
	port: Number(process.env.PORT || 3000),
	hostname: process.env.HOST || '0.0.0.0',
	async fetch(request, self) {
		// A full page takes longer than the default idle timeout of 10 s.
		self.timeout(request, 0)
		try {
			return await answer(request)
		} catch (err) {
			if (err instanceof BadRequest) return new Response(err.message, { status: 400 })
			if (err instanceof ToolError) return new Response(err.message, { status: 422 })
			if (!request.signal.aborted) console.error('[ocr]', err)
			return new Response('failed', { status: 500 })
		}
	},
})
console.log(`[ocr] listening on ${server.url}`)

// As process 1 of the container it has to handle the signal to stop. Nothing is
// lost: the app asks for an interrupted page again.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0))
