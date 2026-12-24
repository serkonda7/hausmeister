// Hono middleware for routes that need a signed-in, active user: sets `c.var.ctx`, answers 401 (signed out) or 403 (role missing) through app.onError.
// Procedures do the same in ../rpc/router.ts.
import { createMiddleware } from 'hono/factory'
import { authCtxFromRequest, requireRole } from '../auth/context'
import type { Role } from '../authz/ctx'
import type { AppEnv } from './env'
import { HttpError } from './errors'

export const requireAuth = (...roles: Role[]) =>
	createMiddleware<AppEnv>(async (c, next) => {
		const ctx = await authCtxFromRequest(c.req.raw)
		if (!ctx) throw new HttpError(401, 'Not authenticated')
		if (roles.length) requireRole(ctx, ...roles)
		c.set('ctx', ctx)
		await next()
	})
