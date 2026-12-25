// Procedures for public links. `open` and `unlock` serve the public page (/share/$token) without a session:
// both are throttled per client IP, and password attempts also lock per link.
import 'shared/src/arktype.config'
import {
	createShareInput,
	openShareInput,
	shareIdInput,
	shareTargetInput,
	unlockShareInput,
} from 'shared/src/shares/inputs'
import type { SharedPage } from 'shared/src/shares/types'
import { LoginLockout } from '../auth/lockout'
import { getDb } from '../db/client'
import { getEnv } from '../env'
import { HttpError } from '../http/errors'
import { clientIp, createRateLimiter, type RateLimiter } from '../http/rate-limit'
import { ItemsError } from '../items/errors'
import { ok, procedure } from '../rpc/procedure'
import {
	checkSharePassword,
	createShare,
	findShare,
	listShares,
	revokeShare,
	sharedContent,
} from './service'
import { isUnlocked, unlockCookie } from './unlock'

const opens = createRateLimiter({ windowMs: 15 * 60_000, max: 120 })
const unlocks = createRateLimiter({ windowMs: 15 * 60_000, max: 20 })
const lockout = new LoginLockout()

const rateLimited = () => new HttpError(429, 'RATE_LIMITED')

function throttle(limiter: RateLimiter, headers: Headers) {
	if (!limiter.hit(clientIp(headers))) throw rateLimited()
}

export const sharesRpc = {
	list: procedure({ input: shareTargetInput }, ({ ctx, data }) => listShares(getDb(), ctx, data)),
	create: procedure({ input: createShareInput }, ({ ctx, data }) =>
		createShare(getDb(), ctx, data, getEnv().ORIGIN),
	),
	revoke: procedure({ input: shareIdInput }, ({ ctx, data }) => {
		revokeShare(getDb(), ctx, data)
		return ok
	}),

	/** Null for every link that doesn't work (unknown, expired, revoked, suspended). */
	open: procedure({ public: true, input: openShareInput }, ({ data, c }): SharedPage | null => {
		throttle(opens, c.req.raw.headers)
		const open = findShare(getDb(), data.token)
		if (!open) return null
		if (!isUnlocked(open.link, c.req.raw.headers)) return { state: 'locked' }
		return { state: 'open', content: sharedContent(getDb(), open) }
	}),

	/** Checks the password and sets the unlock cookie. */
	unlock: procedure({ public: true, input: unlockShareInput }, async ({ data, c }) => {
		throttle(unlocks, c.req.raw.headers)
		const open = findShare(getDb(), data.token)
		if (!open) throw new ItemsError(404, 'SHARE_NOT_FOUND')
		const { link } = open
		if (lockout.check(link.id).locked) throw rateLimited()
		if (!(await checkSharePassword(link, data.password))) {
			lockout.fail(link.id)
			throw new ItemsError(403, 'SHARE_PASSWORD_WRONG')
		}
		lockout.succeed(link.id)
		if (link.passwordHash !== null) c.header('set-cookie', unlockCookie(link))
		return ok
	}),
}
