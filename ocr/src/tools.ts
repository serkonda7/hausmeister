// The programs that read a scanned PDF: poppler (pdfinfo, pdftoppm) and tesseract.
// The image brings them (ocr/Dockerfile). For development:
//   apt install poppler-utils tesseract-ocr tesseract-ocr-deu tesseract-ocr-frk
import type { OcrMode, OcrScript } from 'shared/src/bibliography/document'

/** Long edge of the picture that is read, in pixels: A4 at 300 dpi. */
const SCAN_EDGE = 3508

const LANGUAGE: Record<OcrScript, string> = { roman: 'deu', fraktur: 'frk' }

/** Tesseract's page segmentation modes. */
const SEGMENTATION: Record<OcrMode, string> = { blocks: '3', rows: '4' }

/** The program ran and refused its input. */
export class ToolError extends Error {}

/** Aborting `signal` kills the program. */
async function run(
	cmd: [string, ...string[]],
	signal: AbortSignal,
	stdin?: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
	signal.throwIfAborted()
	const child = Bun.spawn(cmd, {
		stdin: stdin ?? 'ignore',
		stdout: 'pipe',
		stderr: 'pipe',
		signal,
		killSignal: 'SIGKILL',
		// More threads barely speed tesseract up, but take every core from the app.
		env: { ...process.env, OMP_THREAD_LIMIT: '1' },
	})
	const [out, err, code] = await Promise.all([
		new Response(child.stdout).bytes(),
		new Response(child.stderr).text(),
		child.exited,
	])
	signal.throwIfAborted()
	if (code !== 0) throw new ToolError(`${cmd[0]} exited with ${code}: ${err.trim().slice(-500)}`)
	return out
}

/** Throws a ToolError for a PDF that is damaged or needs a password. */
export async function pageCount(path: string, signal: AbortSignal): Promise<number> {
	const out = new TextDecoder().decode(await run(['pdfinfo', path], signal))
	const pages = Number(/^Pages:\s+(\d+)$/m.exec(out)?.[1])
	if (!pages) throw new ToolError('pdfinfo reported no pages')
	return pages
}

/** One page as a JPEG picture. */
export function drawPage(path: string, page: number, signal: AbortSignal) {
	const n = String(page)
	return run(
		['pdftoppm', '-f', n, '-l', n, '-scale-to', String(SCAN_EDGE), '-jpeg', path],
		signal,
	)
}

/** The text of a picture with the place of every word, as hOCR. */
export function readPage(
	image: Uint8Array<ArrayBuffer>,
	script: OcrScript,
	mode: OcrMode,
	signal: AbortSignal,
) {
	return run(
		[
			'tesseract',
			'stdin',
			'stdout',
			'-l',
			LANGUAGE[script],
			'--dpi',
			'300',
			'--psm',
			SEGMENTATION[mode],
			'-c',
			'tessedit_create_hocr=1',
		],
		signal,
		image,
	)
}
