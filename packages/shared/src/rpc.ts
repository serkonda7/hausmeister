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

function isTag(v: object, key: string): boolean {
	const keys = Object.keys(v)
	return keys.length === 1 && keys[0] === key
}

/** Inverse of encodeRpc; an empty string decodes as undefined. */
export function decodeRpc(text: string): unknown {
	if (text === '') return undefined
	return JSON.parse(text, (_key, v) => {
		if (v === null || typeof v !== 'object' || Array.isArray(v)) return v
		if (isTag(v, '$date')) return new Date(v.$date)
		if (isTag(v, '$map') && Array.isArray(v.$map)) return new Map(v.$map)
		if (isTag(v, '$set') && Array.isArray(v.$set)) return new Set(v.$set)
		return v
	})
}
