// Hono environment of the app: routes behind `requireAuth` read the caller's AuthCtx as `c.var.ctx`.
import type { AuthCtx } from '../authz/ctx'

export type AppEnv = {
	Variables: {
		ctx: AuthCtx
		/** Name of the RPC procedure being called (request-timing.ts). */
		procedure?: string
	}
}
