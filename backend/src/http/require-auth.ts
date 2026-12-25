// Hono middleware for routes that need a signed-in, active user: sets `c.var.ctx`, answers 401 (signed out) through app.onError.
// Procedures do the same in ../rpc/router.ts.
import { createMiddleware } from 'hono/factory'
import { authCtxFromRequest } from '../auth/context'
import type { AppEnv } from './env'
import { HttpError } from './errors'

export const requireAuth = () =>
	createMiddleware<AppEnv>(async (c, next) => {
		const ctx = await authCtxFromRequest(c.req.raw)
		if (!ctx) throw new HttpError(401, 'Not authenticated')
		c.set('ctx', ctx)
		await next()
	})
