// Wire format of the app's RPC endpoint (POST /api/rpc/<namespace>.<procedure>, backend/src/rpc).
// JSON, except that Date, Map and Set survive the round trip: services return Dates (loans, notifications, history) and the UI formats them as such.
// An error answers with a non-2xx status and `{ error: "CODE" }` (or "CODE:detail"); the client throws it as `new Error("CODE")`, which is what errorText / parseItemsError read.

export const RPC_PATH = '/api/rpc'

export type RpcErrorBody = { error: string }

type Tagged = { $date: number } | { $map: [unknown, unknown][] } | { $set: unknown[] }

/** `value` with every Date, Map and Set tagged. Copies only the containers around one, so most answers go to JSON.stringify as they are. */
function tagAll(value: unknown): unknown {
	if (value === null || typeof value !== 'object') return value
	if (value instanceof Date) return { $date: value.getTime() } satisfies Tagged
	if (value instanceof Map)
		return { $map: tagAll([...value]) as [unknown, unknown][] } satisfies Tagged
	if (value instanceof Set) return { $set: tagAll([...value]) as unknown[] } satisfies Tagged
	if (Array.isArray(value)) {
		let copy: unknown[] | undefined
		for (let i = 0; i < value.length; i++) {
			const child: unknown = value[i]
			const tagged = tagAll(child)
			if (tagged !== child) {
				copy ??= value.slice()
				copy[i] = tagged
			}
		}
		return copy ?? value
	}
	const obj = value as Record<string, unknown>
	let copy: Record<string, unknown> | undefined
	for (const key of Object.keys(obj)) {
		const child = obj[key]
		if (child === null || typeof child !== 'object') continue
		const tagged = tagAll(child)
		if (tagged !== child) {
			copy ??= { ...obj }
			copy[key] = tagged
		}
	}
	return copy ?? value
}

/**
 * JSON text of `value`; undefined encodes as an empty string.
 * No JSON.stringify replacer: it calls back into JS for every scalar, which is slow in the compiled server.
 */
export function encodeRpc(value: unknown): string {
	return value === undefined ? '' : JSON.stringify(tagAll(value))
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
