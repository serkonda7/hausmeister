// Small encoding helper on web APIs (Uint8Array base64, getRandomValues), so server code needs no Node Buffer.

/** `bytes` random bytes as unpadded base64url (URL- and cookie-safe). */
export function randomToken(bytes: number): string {
	return crypto
		.getRandomValues(new Uint8Array(bytes))
		.toBase64({ alphabet: 'base64url', omitPadding: true })
}
