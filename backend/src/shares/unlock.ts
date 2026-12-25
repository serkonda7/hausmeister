// Remembers that a browser entered a link's password: a signed, HttpOnly cookie per link, valid for a day.
// The signature covers the link and its password hash, so it opens no other link and cannot be made up.
import { readCookie } from '../auth/lockout'
import type { ShareLink } from '../db/schema'
import { getEnv } from '../env'

const MAX_AGE_S = 24 * 60 * 60
const utf8 = new TextEncoder()

const https = () => getEnv().ORIGIN.startsWith('https://')
const cookieName = (link: ShareLink) => `${https() ? '__Host-hm' : 'hm'}-share-${link.id}`

const sign = (link: ShareLink, until: string) =>
	new Bun.CryptoHasher('sha256', getEnv().BETTER_AUTH_SECRET)
		.update(`hm-share:${link.id}:${link.passwordHash}:${until}`)
		.digest('base64url')

/** Set-Cookie value for a browser that just entered the right password. */
export function unlockCookie(link: ShareLink, now = Date.now()): string {
	const until = String(now + MAX_AGE_S * 1000)
	const secure = https() ? '; Secure' : ''
	return `${cookieName(link)}=${until}.${sign(link, until)}; Path=/; Max-Age=${MAX_AGE_S}; HttpOnly; SameSite=Strict${secure}`
}

/** True for links without a password, and for browsers that entered it within the last day. */
export function isUnlocked(link: ShareLink, headers: Headers, now = Date.now()): boolean {
	if (link.passwordHash === null) return true
	const [until, signature] = readCookie(headers, cookieName(link))?.split('.') ?? []
	if (!until || !signature || !(Number(until) > now)) return false
	const want = utf8.encode(sign(link, until))
	const got = utf8.encode(signature)
	return want.length === got.length && crypto.timingSafeEqual(want, got)
}
