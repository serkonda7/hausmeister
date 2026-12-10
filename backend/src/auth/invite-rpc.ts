// Public procedures for the invite page (/invite/$token). These are the only data-touching procedures without a session: the invitee has no account yet.
// Both are throttled per client IP, and every kind of invalid token (unknown, used, expired, revoked) gets the same answer.
import { z } from 'zod'
import { getDb } from '../db/client'
import { clientIp, createRateLimiter } from '../http/rate-limit'
import { procedure } from '../rpc/procedure'
import { getAuth, HttpError } from './context'
import { acceptInvite, inviteStatus } from './invites'

const lookups = createRateLimiter({ windowMs: 15 * 60_000, max: 30 })
const accepts = createRateLimiter({ windowMs: 15 * 60_000, max: 10 })

function throttle(limiter: typeof lookups, headers: Headers) {
	if (!limiter.hit(clientIp(headers))) throw new HttpError(429, 'RATE_LIMITED')
}

const token = z.string().min(1).max(200)

export const invitesRpc = {
	/** `{ role }` for a usable invite, otherwise null. */
	get: procedure({ public: true, input: z.object({ token }) }, ({ data, c }) => {
		throttle(lookups, c.req.raw.headers)
		return inviteStatus(getDb(), data.token)
	}),

	/**
	 * Creates the account and signs the new user in (the session cookie is set on this response).
	 * Throws INVITE_INVALID, RATE_LIMITED or a UserInputError code.
	 */
	accept: procedure(
		{
			public: true,
			input: z.object({
				token,
				username: z.string().max(100),
				displayName: z.string().max(200),
				password: z.string().max(200),
			}),
		},
		async ({ data, c }) => {
			throttle(accepts, c.req.raw.headers)
			const user = await acceptInvite(getDb(), data)
			const { headers } = await getAuth().api.signInUsername({
				body: { username: user.username, password: data.password },
				headers: c.req.raw.headers,
				returnHeaders: true,
			})
			for (const cookie of headers.getSetCookie())
				c.header('set-cookie', cookie, { append: true })
			return { ok: true as const }
		},
	),
}
