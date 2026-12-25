// The error services throw, and how a route or procedure answers it: `{ error: "CODE" }`.
// Codes reach the UI (packages/shared/src/error-text.ts and items/errors.ts map them to German); anything unexpected is logged and answers 500 INTERNAL, so internals never leave the server.
import { APIError } from 'better-auth/api'
import type { RpcErrorBody } from 'shared/src/rpc'

/** `message` is the code the client gets. Features subclass it with their own codes. */
export class HttpError extends Error {
	constructor(
		public readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503,
		message: string,
	) {
		super(message)
		this.name = 'HttpError'
	}
}

export function errorResponse(err: unknown): Response {
	const json = (status: number, error: string) =>
		Response.json({ error } satisfies RpcErrorBody, { status })
	if (err instanceof HttpError) return json(err.status, err.message)
	if (err instanceof APIError) return json(err.statusCode, err.body?.code ?? err.message)
	console.error('[http] unhandled error:', err)
	return json(500, 'INTERNAL')
}
