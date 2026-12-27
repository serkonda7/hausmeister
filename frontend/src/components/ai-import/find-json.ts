// Finds the JSON in an AI's answer, pasted as a whole.

export type Json = Record<string, unknown>
export const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

export const NOTHING = Symbol('no JSON')
function tryJson(text: string | undefined): unknown {
	try {
		return text === undefined ? NOTHING : JSON.parse(text)
	} catch {
		return NOTHING
	}
}

/** The JSON itself, in a code block, or a list or object (`brackets`) between other text. */
export function findJson(text: string, brackets: '[]' | '{}'): unknown {
	const plain = text.replace(/^\uFEFF/, '').trim()
	const candidates = [
		plain,
		/```\w*\s*\n([\s\S]*?)\n\s*```/.exec(plain)?.[1],
		plain.slice(Math.max(0, plain.indexOf(brackets[0]!)), plain.lastIndexOf(brackets[1]!) + 1),
	]
	for (const c of candidates) {
		const value = tryJson(c)
		if (value !== NOTHING) return value
	}
	return NOTHING
}
