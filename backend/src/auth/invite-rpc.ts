// Public procedures for the invite page (/invite/$token). Google signup starts in google-rpc.ts.
// Both are throttled per client IP, and every kind of invalid token (unknown, used, expired, revoked) gets the same answer.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { getDb } from '../db/client'
import { getEnv } from '../env'
import { HttpError } from '../http/errors'
import { clientIp, createRateLimiter } from '../http/rate-limit'
import { procedure } from '../rpc/procedure'
import { PASSWORD_MIN_LENGTH } from './auth'
import { getAuth } from './context'
import { acceptInvite, inviteStatus } from './invites'

const lookups = createRateLimiter({ windowMs: 15 * 60_000, max: 30 })
const accepts = createRateLimiter({ windowMs: 15 * 60_000, max: 10 })

function throttle(limiter: typeof lookups, headers: Headers) {
	if (!limiter.hit(clientIp(headers))) throw new HttpError(429, 'RATE_LIMITED')
}

const token = type('1 <= string <= 200')

export const invitesRpc = {
	/** Role name and password minimum for a usable invite, otherwise null. */
	get: procedure({ public: true, input: type({ token }) }, ({ data, c }) => {
		throttle(lookups, c.req.raw.headers)
		const invite = inviteStatus(getDb(), data.token)
		return invite
			? { ...invite, minLength: PASSWORD_MIN_LENGTH, google: !!getEnv().GOOGLE_CLIENT_ID }
			: null
	}),

	/**
	 * Creates the account and signs the new user in (the session cookie is set on this response).
	 * Throws INVITE_INVALID, RATE_LIMITED or a UserInputError code.
	 */
	accept: procedure(
		{
			public: true,
			input: type({
				token,
				username: 'string <= 100',
				displayName: 'string <= 200',
				password: 'string <= 200',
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
