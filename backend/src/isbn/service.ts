// ISBN auto-fill for quick add and shelf mode.
// Admins and members only (the ones who add items), rate-limited per user so a stuck scanner cannot hammer the libraries.
// ISBN_LOOKUP=off (env) turns the outbound calls off: every lookup is then "unavailable" and people type the data in.
// The sources and their order come from the type's `isbn` field (`lookup`); without a type, DNB then Open Library.

import 'shared/src/arktype.config'
import { type } from 'arktype'
import { toIsbn13 } from 'shared/src/isbn'
import type { BookLookupResult } from 'shared/src/isbn-types'
import { activeFields, type FieldDefinition, type IsbnLookup } from 'shared/src/item-types/fields'
import { idSchema } from 'shared/src/items/inputs'
import type { JsonObject } from 'shared/src/items/types'
import { can } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { getEnv } from '../env'
import { HttpError } from '../http/errors'
import { createRateLimiter } from '../http/rate-limit'
import { effectiveFieldsForType } from '../item-types/service'
import { forbidden, ItemsError, parseInput } from '../items/errors'
import { lookupIsbn } from './lookup'
import { bookAttributes } from './map'

const DEFAULT_SOURCES: readonly IsbnLookup[] = ['dnb', 'openlibrary']

export const lookupBookInput = type({
	isbn: '10 <= string <= 20',
	'typeId?': idSchema,
})

const limiter = createRateLimiter({ windowMs: 60_000, max: 60 })

type IsbnField = Extract<FieldDefinition, { kind: 'isbn' }>

/** The type's first active ISBN field (its lookup list says which sources to ask). */
function isbnFieldOf(fields: readonly FieldDefinition[]): IsbnField | undefined {
	return activeFields(fields).find((f): f is IsbnField => f.kind === 'isbn')
}

export async function lookupBook(
	db: AppDb,
	ctx: AuthCtx,
	raw: { isbn: string; typeId?: string },
): Promise<BookLookupResult> {
	if (!can(ctx, 'items.write')) throw forbidden()
	const input = parseInput(lookupBookInput, raw)
	const isbn = toIsbn13(input.isbn)
	if (!isbn) throw new ItemsError(422, 'ISBN_INVALID')
	const fields = input.typeId ? effectiveFieldsForType(db, input.typeId) : []
	const field = isbnFieldOf(fields)
	const sources = field?.lookup?.length ? field.lookup : DEFAULT_SOURCES
	if (!limiter.hit(ctx.userId)) throw new HttpError(429, 'RATE_LIMITED')
	if (getEnv().ISBN_LOOKUP === 'off') return { status: 'unavailable', isbn }
	const r = await lookupIsbn(isbn, sources)
	if (r.status !== 'found') return { status: r.status, isbn }
	return {
		status: 'found',
		book: r.book,
		name: r.book.title,
		attributes: bookAttributes(fields, r.book) as JsonObject,
	}
}
