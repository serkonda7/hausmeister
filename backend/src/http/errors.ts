// Turns what a route or procedure throws into the JSON error answer `{ error: "CODE" }`.
// Codes reach the UI (packages/shared/src/error-text.ts and items/errors.ts map them to German); anything unexpected is logged and answers 500 INTERNAL, so internals never leave the server.
import { APIError } from 'better-auth'
import type { RpcErrorBody } from 'shared/src/rpc'
import { AttachmentError } from '../attachments/errors'
import { HttpError } from '../auth/context'
import { InviteInvalidError } from '../auth/invites'
import { UserInputError } from '../auth/users'

export function errorResponse(err: unknown): Response {
	const json = (status: number, error: string) =>
		Response.json({ error } satisfies RpcErrorBody, { status })
	if (err instanceof HttpError) return json(err.status, err.message)
	if (err instanceof AttachmentError) return json(err.status, err.message)
	if (err instanceof UserInputError || err instanceof InviteInvalidError)
		return json(422, err.message)
	if (err instanceof APIError) return json(err.statusCode, err.body?.code ?? err.message)
	console.error('[http] unhandled error:', err)
	return json(500, 'INTERNAL')
}
