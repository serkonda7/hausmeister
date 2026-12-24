import 'shared/src/arktype.config'
import { type } from 'arktype'
import { and, eq } from 'drizzle-orm'
import type { Context } from 'hono'
import { loginRedirect } from 'shared/src/login-redirect'
import { getDb } from '../db/client'
import { accounts } from '../db/schema'
import { getEnv } from '../env'
import type { AppEnv } from '../http/env'
import { HttpError } from '../http/errors'
import { clientIp, createRateLimiter } from '../http/rate-limit'
import { ok, procedure } from '../rpc/procedure'
import { getAuth } from './context'
import { loginMethods } from './google'
import { InviteInvalidError, inviteStatus } from './invites'

const starts = createRateLimiter({ windowMs: 60_000, max: 10 })

function start(c: Context<AppEnv>) {
	const env = getEnv()
	if (!env.GOOGLE_CLIENT_ID) throw new HttpError(404, 'NOT_FOUND')
	const headers = c.req.raw.headers
	if (!starts.hit(clientIp(headers))) throw new HttpError(429, 'RATE_LIMITED')
	return { headers, origin: env.ORIGIN }
}

function redirectToGoogle(
	c: Context<AppEnv>,
	result: { headers: Headers; response: { url?: string } },
) {
	if (!result.response.url) throw new HttpError(422, 'GOOGLE_FAILED')
	for (const cookie of result.headers.getSetCookie())
		c.header('set-cookie', cookie, { append: true })
	return result.response.url
}

async function requireRecentLogin(headers: Headers) {
	const session = await getAuth().api.getSession({ headers })
	if (!session || Date.now() - session.session.createdAt.getTime() > 10 * 60_000)
		throw new HttpError(403, 'SESSION_NOT_FRESH')
}

export const googleRpc = {
	googleEnabled: procedure({ public: true, get: true }, () => !!getEnv().GOOGLE_CLIENT_ID),
	loginMethods: procedure({}, ({ ctx }) => ({
		...loginMethods(getDb(), ctx.userId),
		enabled: !!getEnv().GOOGLE_CLIENT_ID,
	})),
	// Never forward arbitrary provider options, redirects or id tokens.
	googleSignIn: procedure(
		{
			public: true,
			input: type({ 'invite?': '1 <= string <= 100', 'redirect?': 'string <= 2000' }),
		},
		async ({ c, data }) => {
			const { headers, origin } = start(c)
			if (data.invite && !inviteStatus(getDb(), data.invite)) throw new InviteInvalidError()
			const result = await getAuth().api.signInSocial({
				headers,
				returnHeaders: true,
				body: {
					provider: 'google',
					disableRedirect: true,
					callbackURL: origin + (data.invite ? '/' : loginRedirect(data.redirect)),
					errorCallbackURL: `${origin}/login`,
					additionalData: data.invite ? { invite: data.invite } : {},
				},
			})
			return redirectToGoogle(c, result)
		},
	),
	linkGoogle: procedure({}, async ({ c, ctx }) => {
		const { headers, origin } = start(c)
		await requireRecentLogin(headers)
		if (loginMethods(getDb(), ctx.userId).google) throw new HttpError(409, 'GOOGLE_FAILED')
		const result = await getAuth().api.linkSocialAccount({
			headers,
			returnHeaders: true,
			body: {
				provider: 'google',
				disableRedirect: true,
				callbackURL: `${origin}/account`,
				errorCallbackURL: `${origin}/account`,
			},
		})
		return redirectToGoogle(c, result)
	}),
	unlinkGoogle: procedure({}, async ({ c, ctx }) => {
		const headers = c.req.raw.headers
		await requireRecentLogin(headers)
		const db = getDb()
		const account = db
			.select({ id: accounts.id })
			.from(accounts)
			.where(and(eq(accounts.userId, ctx.userId), eq(accounts.providerId, 'google')))
			.get()
		if (!account || !loginMethods(db, ctx.userId).password)
			throw new HttpError(409, 'GOOGLE_FAILED')
		await getAuth().api.unlinkAccount({ headers, body: { accountId: account.id } })
		return ok
	}),
}
