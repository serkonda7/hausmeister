// A minimal ZIP writer: files are stored, not compressed (pictures would not get
// smaller). Read one at a time, so a large archive is never in memory as a whole.
// No ZIP64: limited to 65535 files and 4 GB, far above what a document can reach.

export type ZipEntry = { name: string; read: () => Promise<Uint8Array> | Uint8Array }

/** Names are UTF-8 (flag 0x800); the date is fixed, 1980-01-01, the earliest there is. */
function header(signature: number, size: number, name: Uint8Array, crc: number, bytes: number) {
	const central = size === 46
	const out = new Uint8Array(size + name.length)
	const view = new DataView(out.buffer)
	view.setUint32(0, signature, true)
	// The central header repeats the local one two bytes later, after "version made by".
	const at = central ? 6 : 4
	if (central) view.setUint16(4, 20, true)
	view.setUint16(at, 20, true)
	view.setUint16(at + 2, 0x800, true)
	view.setUint16(at + 8, 0x21, true)
	view.setUint32(at + 10, crc, true)
	view.setUint32(at + 14, bytes, true)
	view.setUint32(at + 18, bytes, true)
	view.setUint16(at + 22, name.length, true)
	out.set(name, size)
	return { out, view }
}

export function zipStream(entries: readonly ZipEntry[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder()
	const directory: Uint8Array[] = []
	let offset = 0
	let next = 0
	return new ReadableStream<Uint8Array>({
		async pull(controller) {
			const entry = entries[next++]
			if (entry) {
				const data = await entry.read()
				const name = encoder.encode(entry.name)
				const crc = Bun.hash.crc32(data)
				const local = header(0x04034b50, 30, name, crc, data.length).out
				const central = header(0x02014b50, 46, name, crc, data.length)
				central.view.setUint32(42, offset, true)
				directory.push(central.out)
				offset += local.length + data.length
				controller.enqueue(local)
				if (data.length) controller.enqueue(data)
				return
			}
			const size = directory.reduce((sum, d) => sum + d.length, 0)
			const end = new DataView(new ArrayBuffer(22))
			end.setUint32(0, 0x06054b50, true)
			end.setUint16(8, entries.length, true)
			end.setUint16(10, entries.length, true)
			end.setUint32(12, size, true)
			end.setUint32(16, offset, true)
			for (const d of directory) controller.enqueue(d)
			controller.enqueue(new Uint8Array(end.buffer))
			controller.close()
		},
	})
}
