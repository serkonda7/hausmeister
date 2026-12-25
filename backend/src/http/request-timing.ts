// Request timings per endpoint for the admin status page. In memory only, reset on restart.
import { createMiddleware } from 'hono/factory'
import { matchedRoutes } from 'hono/route'
import type { AppEnv } from './env'

const TOP_ENDPOINTS = 10

export type EndpointTiming = { endpoint: string; count: number; averageMs: number; maxMs: number }

const timings = new Map<string, { count: number; totalMs: number; maxMs: number }>()

/**
 * Files each request under its route pattern, RPC calls under their procedure.
 * Only known endpoints are kept, so callers cannot grow the map.
 */
export const requestTiming = createMiddleware<AppEnv>(async (c, next) => {
	const start = performance.now()
	await next()
	const ms = performance.now() - start
	const method = c.req.method
	if (method !== 'GET' && method !== 'POST') return
	// The last match is the handler, ahead of the SPA fallback; other paths match only "*".
	const route = c.var.procedure
		? `/api/rpc/${c.var.procedure}`
		: matchedRoutes(c)
				.filter((r) => /^\/(api|files|health)\b/.test(r.path))
				.at(-1)?.path
	if (!route || route === '/api/rpc/:path') return // unknown path or procedure
	const key = `${method} ${route}`
	const timing = timings.get(key) ?? { count: 0, totalMs: 0, maxMs: 0 }
	timing.count++
	timing.totalMs += ms
	timing.maxMs = Math.max(timing.maxMs, ms)
	timings.set(key, timing)
})

/** The endpoints with the highest average duration, slowest first. */
export function slowestEndpoints(): EndpointTiming[] {
	return [...timings]
		.map(([endpoint, t]) => ({
			endpoint,
			count: t.count,
			averageMs: t.totalMs / t.count,
			maxMs: t.maxMs,
		}))
		.sort((a, b) => b.averageMs - a.averageMs)
		.slice(0, TOP_ENDPOINTS)
}
