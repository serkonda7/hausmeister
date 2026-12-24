// The error thrown by the items, locations, tags, search and history services.
// Its message is "CODE" or "CODE:detail" (codes and German text:
// packages/shared/src/items/errors.ts). Invisible items answer exactly like missing ones:
// ITEM_NOT_FOUND (404), never ITEM_FORBIDDEN.

import { type ArkError, type ArkErrors, type } from 'arktype'
import type { ItemsErrorCode } from 'shared/src/items/errors'
import { HttpError } from '../http/errors'

export class ItemsError extends HttpError {
	constructor(
		status: 403 | 404 | 409 | 422,
		public readonly code: ItemsErrorCode,
		public readonly detail?: string,
	) {
		super(status, detail ? `${code}:${detail}` : code)
		this.name = 'ItemsError'
	}
}

export const notFound = () => new ItemsError(404, 'ITEM_NOT_FOUND')
export const forbidden = () => new ItemsError(403, 'ITEM_FORBIDDEN')
export const conflict = () => new ItemsError(409, 'VERSION_CONFLICT')

/** INVALID_INPUT with the first issue as detail ("<path>: <message>"). */
export function invalidInput(errors: ArkErrors): ItemsError {
	const issue: ArkError | undefined = errors.issues[0]
	const where = issue?.path.length ? `${issue.path.map(String).join('.')}: ` : ''
	return new ItemsError(422, 'INVALID_INPUT', `${where}${issue?.message ?? 'invalid'}`)
}

/** Parses service input (the services can be called without a procedure, e.g. by scripts). */
export function parseInput<T>(schema: (data: unknown) => T | ArkErrors, input: unknown): T {
	const r = schema(input)
	if (r instanceof type.errors) throw invalidInput(r)
	return r
}
