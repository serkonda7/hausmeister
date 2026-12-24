// Opaque page cursors: JSON as unpadded base64url.
import { ItemsError } from './items/errors'

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })

export function encodeCursor(value: unknown): string {
	return enc.encode(JSON.stringify(value)).toBase64({ alphabet: 'base64url', omitPadding: true })
}

/** The value in a cursor; CURSOR_INVALID when it can't be read or `valid` refuses it. */
export function decodeCursor<T>(raw: string, valid: (value: unknown) => value is T): T {
	try {
		const value: unknown = JSON.parse(
			dec.decode(Uint8Array.fromBase64(raw, { alphabet: 'base64url' })),
		)
		if (valid(value)) return value
	} catch {
		// not base64url, not UTF-8 or not JSON
	}
	throw new ItemsError(422, 'CURSOR_INVALID')
}

/** Position in a newest-first list: a timestamp plus the row id as tie-breaker. */
export type TimeCursor = { at: number; id: string }

export function isTimeCursor(value: unknown): value is TimeCursor {
	const c = value as Partial<TimeCursor> | null
	return typeof c?.at === 'number' && typeof c.id === 'string'
}
