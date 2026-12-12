// Plain checks for routes' `validateSearch`. The router runs validateSearch while matching, so it lives in the entry chunk: these keep the ArkType runtime out of the first load.
// Each returns undefined (or drops the entry) for a value that doesn't fit instead of throwing, so an old or hand-edited link still opens.
// The router has already JSON-parsed the values: `?n=3` arrives as the number 3, `?a=x&a=y` as an array.

/** A string of `min`..`max` characters. */
export function str(raw: unknown, max: number, min = 0): string | undefined {
	return typeof raw === 'string' && raw.length >= min && raw.length <= max ? raw : undefined
}

/** An id as the URL carries it (1..64 characters). */
export const id = (raw: unknown) => str(raw, 64, 1)

export function oneOf<const T extends string>(values: readonly T[], raw: unknown): T | undefined {
	return typeof raw === 'string' && (values as readonly string[]).includes(raw)
		? (raw as T)
		: undefined
}

/** An integer in `min`..`max`, also from a numeric string. */
export function int(raw: unknown, min: number, max: number): number | undefined {
	const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
	return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

/** A switch in the URL: `1`, `true` (also as strings). */
export const flag = (raw: unknown): true | undefined =>
	raw === true || raw === 1 || raw === '1' || raw === 'true' ? true : undefined

/** One value or a list of them; drops bad and duplicate entries, keeps at most `max`. */
export function listOf<T>(raw: unknown, max: number, parse: (v: unknown) => T | undefined): T[] {
	if (raw == null) return []
	const arr = Array.isArray(raw) ? raw : [raw]
	const out: T[] = []
	const seen = new Set<string>()
	for (const v of arr) {
		const parsed = parse(v)
		if (parsed === undefined) continue
		const key = JSON.stringify(parsed)
		if (seen.has(key)) continue
		seen.add(key)
		out.push(parsed)
		if (out.length >= max) break
	}
	return out
}
