// Wire format of the app's RPC endpoint (POST /api/rpc/<namespace>.<procedure>, backend/src/rpc).
// JSON, except that Date, Map and Set survive the round trip: services return Dates (loans, notifications, history) and the UI formats them as such.
// An error answers with a non-2xx status and `{ error: "CODE" }` (or "CODE:detail"); the client throws it as `new Error("CODE")`, which is what errorText / parseItemsError read.

export const RPC_PATH = '/api/rpc'

export type RpcErrorBody = { error: string }

type Tagged = { $date: number } | { $map: [unknown, unknown][] } | { $set: unknown[] }

function tag(value: unknown): unknown {
	if (value instanceof Date) return { $date: value.getTime() } satisfies Tagged
	if (value instanceof Map) return { $map: [...value] } satisfies Tagged
	if (value instanceof Set) return { $set: [...value] } satisfies Tagged
	return value
}

/** JSON text of `value`; undefined encodes as an empty string. */
export function encodeRpc(value: unknown): string {
	if (value === undefined) return ''
	// `this[key]` is the raw value: Date.prototype.toJSON has already run on `v`.
	return JSON.stringify(value, function (this: Record<string, unknown>, key, v) {
		const raw = this[key]
		return raw instanceof Date || raw instanceof Map || raw instanceof Set ? tag(raw) : v
	})
}

// Walk only containers after native JSON parsing. A JSON.parse reviver also
// calls back into JS for every scalar, including every field of a list row.
function revive(value: unknown): unknown {
	if (value === null || typeof value !== 'object') return value
	const obj = value as Record<string, unknown>
	const keys = Object.keys(obj)
	for (const key of keys) {
		const child = obj[key]
		if (child !== null && typeof child === 'object') obj[key] = revive(child)
	}
	if (keys.length === 1) {
		if (keys[0] === '$date') return new Date(obj.$date as number)
		if (keys[0] === '$map' && Array.isArray(obj.$map)) return new Map(obj.$map)
		if (keys[0] === '$set' && Array.isArray(obj.$set)) return new Set(obj.$set)
	}
	return value
}

/** Inverse of encodeRpc; an empty string decodes as undefined. */
export function decodeRpc(text: string): unknown {
	if (text === '') return undefined
	const value: unknown = JSON.parse(text)
	// A tag's dollar sign can also be encoded as a Unicode escape.
	return text.includes('$') || text.includes('\\u0024') ? revive(value) : value
}
