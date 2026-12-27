// Small encoding helpers on web APIs (Uint8Array base64, getRandomValues), so server code needs no Node Buffer.

/** `bytes` random bytes as unpadded base64url (URL- and cookie-safe). */
export function randomToken(bytes: number): string {
	return crypto
		.getRandomValues(new Uint8Array(bytes))
		.toBase64({ alphabet: 'base64url', omitPadding: true })
}

/** What is stored of a link's token, so the link can be shown exactly once. */
export const hashToken = (token: string): string => Bun.CryptoHasher.hash('sha256', token, 'hex')
