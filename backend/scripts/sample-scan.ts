// Invented two-page scans for the dev data: a picture of every page, the text
// "read" from it, and the PDF they came from. Dev-only, like seed-dev-data.ts.
import sharp from 'sharp'

const WIDTH = 1240
const HEIGHT = 1754
const FIGURE = { left: 140, top: 700, width: 960, height: 560 }

type Page = {
	/** As printed, line by line. An empty line separates paragraphs. */
	printed: string[]
	/** What the text recognition made of it, with a mistake or two left to correct. */
	markdown: (figure: string) => string
	figure?: boolean
}

const CHRONICLE: Page[] = [
	{
		printed: [
			'Die Ziegelei am Waldrand',
			'',
			'Im Jahre 1897 errichteten die Gebrüder Roth',
			'am Waldrand einen Ringofen mit vierzehn',
			'Kammern. Der Lehm kam aus der Grube',
			'gleich oberhalb des Werkes.',
			'',
			'Um 1930 standen etwa vierzig Männer und',
			'Frauen bei der Ziegelei in Lohn und Brot.',
		],
		markdown: () =>
			'## Die Ziegelei am Waldrand\n\nIm Jahre 1897 errichteten die Gebrüder Roth am Waldrand einen Ringofen mit vierzehn Kammern. Der Lehm kam aus der Grube gleich oberha1b des Werkes.\n\nUm 193O standen etwa vierzig Männer und Frauen bei der Ziegelei in Lohn und Brot.',
	},
	{
		printed: [
			'Das Ende des Betriebs',
			'',
			'Im Herbst 1968 wurde der letzte Brand',
			'aus dem Ofen gezogen. Seither steht das',
			'Werk leer, der Schornstein wurde gekappt.',
		],
		figure: true,
		markdown: (figure) =>
			`## Das Ende des Betriebs\n\nIm Herbst 1968 wurde der letzte Brand aus dem Ofen gezogen. Seither steht das Werk leer, der Schomstein wurde gekappt.\n\n![](${figure})\n\nDer Ringofen von Süden, um 1930.`,
	},
]

/** Read without a mistake. */
const MILLS: Page[] = [
	{
		printed: [
			'Die Mühlen im Seltbachtal',
			'',
			'Am Seltbach klapperten um 1800 noch',
			'sechs Mühlen. Die älteste wird schon',
			'im Jahre 1432 genannt.',
		],
		markdown: () =>
			'## Die Mühlen im Seltbachtal\n\nAm Seltbach klapperten um 1800 noch sechs Mühlen. Die älteste wird schon im Jahre 1432 genannt.',
	},
	{
		printed: [
			'Die Untere Sägmühle',
			'',
			'Ihr Wasserrad trieb zwei Gattersägen an.',
			'Seit 1954 läuft die Säge mit Strom, das',
			'Rad blieb erhalten.',
		],
		markdown: () =>
			'## Die Untere Sägmühle\n\nIhr Wasserrad trieb zwei Gattersägen an. Seit 1954 läuft die Säge mit Strom, das Rad blieb erhalten.',
	},
]

const SCANS = { chronicle: CHRONICLE, mills: MILLS }
export type SampleScan = keyof typeof SCANS

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

function pageSvg(page: Page, number: number) {
	const lines = page.printed.map((line, i) => {
		const heading = i === 0 ? ' font-size="60" font-weight="700"' : ''
		return `<text x="140" y="${220 + i * 58}"${heading}>${escapeXml(line)}</text>`
	})
	const { left, top, width, height } = FIGURE
	const picture = page.figure
		? `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#b9a98f"/>
		<path d="M${left + 80} ${top + 480}h560v-150q-280-110-560 0zM${left + 720} ${top + 480}l20-380h70l20 380z" fill="#4a3b30"/>
		<text x="140" y="${top + height + 60}" font-style="italic">Der Ringofen von Süden, um 1930.</text>`
		: ''
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="serif" font-size="42" fill="#222">
	<rect width="${WIDTH}" height="${HEIGHT}" fill="#f4efe2"/>
	${lines.join('')}${picture}
	<text x="620" y="1660" text-anchor="middle">${111 + number}</text>
</svg>`
}

/** A PDF with one full-page JPEG per page. */
function pdfOf(scans: Uint8Array[]): Uint8Array {
	const parts: Buffer[] = []
	const offsets: number[] = []
	let length = 0
	const write = (part: string | Uint8Array) => {
		const bytes = Buffer.from(part)
		parts.push(bytes)
		length += bytes.length
	}
	const object = (id: number, dict: string, stream?: string | Uint8Array) => {
		offsets[id] = length
		write(`${id} 0 obj\n<<${dict}>>\n`)
		if (stream !== undefined) {
			write('stream\n')
			write(stream)
			write('\nendstream\n')
		}
		write('endobj\n')
	}
	// 1 catalog, 2 page tree, then page, content and picture for each scan.
	const pageId = (i: number) => 3 + i * 3
	write('%PDF-1.4\n')
	object(1, '/Type /Catalog /Pages 2 0 R')
	object(
		2,
		`/Type /Pages /Count ${scans.length} /Kids [${scans.map((_, i) => `${pageId(i)} 0 R`).join(' ')}]`,
	)
	for (const [i, scan] of scans.entries()) {
		const id = pageId(i)
		const content = 'q 595 0 0 842 0 0 cm /Scan Do Q'
		object(
			id,
			`/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${id + 1} 0 R /Resources <</XObject <</Scan ${id + 2} 0 R>>>>`,
		)
		object(id + 1, `/Length ${content.length}`, content)
		object(
			id + 2,
			`/Type /XObject /Subtype /Image /Width ${WIDTH} /Height ${HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${scan.length}`,
			scan,
		)
	}
	const xref = length
	const size = offsets.length
	write(`xref\n0 ${size}\n0000000000 65535 f \n`)
	for (const offset of offsets.slice(1)) write(`${String(offset).padStart(10, '0')} 00000 n \n`)
	write(`trailer\n<</Size ${size} /Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`)
	return new Uint8Array(Buffer.concat(parts))
}

export async function sampleScan(scan: SampleScan) {
	const jpegs: Uint8Array[] = []
	const pages = []
	for (const [i, page] of SCANS[scan].entries()) {
		const number = i + 1
		const svg = Buffer.from(pageSvg(page, number))
		const jpeg = await sharp(svg).removeAlpha().jpeg({ quality: 80 }).toBuffer()
		jpegs.push(new Uint8Array(jpeg))
		const name = `seite-${String(number).padStart(3, '0')}-1.webp`
		pages.push({
			number,
			width: WIDTH,
			height: HEIGHT,
			scan: new Uint8Array(await sharp(jpeg).webp({ quality: 70 }).toBuffer()),
			markdown: page.markdown(name),
			figure: page.figure
				? {
						name,
						data: new Uint8Array(
							await sharp(jpeg).extract(FIGURE).webp({ quality: 80 }).toBuffer(),
						),
					}
				: null,
		})
	}
	return { pdf: pdfOf(jpegs), pages }
}
