export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const SHORT_CODE_ALPHABET = `${LETTERS}0123456789`

/** Cryptographically secure random integer, rejecting values to avoid modulo bias. */
export function secureRandomInt(maxExclusive: number): number {
	if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) {
		throw new RangeError('maxExclusive must be an integer between 1 and 2^32')
	}
	const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
	const buffer = new Uint32Array(1)
	let value: number
	do {
		crypto.getRandomValues(buffer)
		value = buffer[0]!
	} while (value >= limit)
	return value % maxExclusive
}

export function generateShortCode(
	length = 6,
	randomInt: (maxExclusive: number) => number = secureRandomInt,
): string {
	let code = ''
	for (let i = 0; i < length; i++) {
		code += SHORT_CODE_ALPHABET[randomInt(SHORT_CODE_ALPHABET.length)]
	}
	return code
}

export function normalizeShortCode(input: string): string {
	return input
		.trim()
		.toUpperCase()
		.replace(/^([A-Z0-9]{3})\s+([A-Z0-9]{3})$/, '$1$2')
}

export function formatShortCode(code: string): string {
	return code.replace(/^([A-Z0-9]{3})([A-Z0-9]{3})$/, '$1 $2')
}

export function isShortCode(input: string): boolean {
	return /^[A-Z0-9]{6}$/.test(normalizeShortCode(input))
}

/**
 * The short code in a scanned value: a label URL (any host, path /q/CODE) or a bare code.
 * Null for anything else (EAN, ISBN, foreign QR codes).
 */
export function shortCodeFromScan(raw: string): string | null {
	const v = raw.trim()
	const m = v.match(/^https?:\/\/[^/\s]+\/q\/([A-Za-z0-9]{6})\/?$/i)
	const code = normalizeShortCode(m?.[1] ?? v)
	return isShortCode(code) ? code : null
}
