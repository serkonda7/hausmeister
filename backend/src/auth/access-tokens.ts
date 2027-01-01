// Personal access tokens: how an AI client signs in to the MCP server (../mcp). Nothing else accepts them.
// Like invite links, a token is shown once and only its SHA-256 is stored.
import { and, count, desc, eq } from 'drizzle-orm'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { accessTokens } from '../db/schema'
import { hashToken, randomToken } from '../encoding'
import { recordEvent } from '../history/record'
import { HttpError } from '../http/errors'
import { loadAuthCtx } from './users'

export type TokenCaller = { ctx: AuthCtx; /** false: a read-only token. */ write: boolean }

/** Recognisable, e.g. for secret scanners. */
const PREFIX = 'hm_'
/** 32 random bytes as base64url. */
const TOKEN_PATTERN = /^hm_[\w-]{43}$/
export const MAX_TOKENS_PER_USER = 20
/** `lastUsedAt` is only this exact, so that reading stays free of writes. */
const LAST_USED_STEP_MS = 5 * 60_000

/** Who a token belongs to; null for unknown and revoked ones and for disabled users. */
export function callerOfToken(db: AppDb, token: string): TokenCaller | null {
	if (!TOKEN_PATTERN.test(token)) return null
	const row = db
		.select({
			id: accessTokens.id,
			userId: accessTokens.userId,
			write: accessTokens.write,
			lastUsedAt: accessTokens.lastUsedAt,
		})
		.from(accessTokens)
		.where(eq(accessTokens.tokenHash, hashToken(token)))
		.get()
	if (!row) return null
	const ctx = loadAuthCtx(db, row.userId)
	if (!ctx) return null
	const now = Date.now()
	if (!row.lastUsedAt || now - row.lastUsedAt.getTime() >= LAST_USED_STEP_MS)
		db.update(accessTokens)
			.set({ lastUsedAt: new Date(now) })
			.where(eq(accessTokens.id, row.id))
			.run()
	return { ctx, write: row.write }
}

/** The caller's own tokens, newest first. */
export function listAccessTokens(db: AppDb, ctx: AuthCtx) {
	return db
		.select({
			id: accessTokens.id,
			name: accessTokens.name,
			write: accessTokens.write,
			createdAt: accessTokens.createdAt,
			lastUsedAt: accessTokens.lastUsedAt,
		})
		.from(accessTokens)
		.where(eq(accessTokens.userId, ctx.userId))
		.orderBy(desc(accessTokens.createdAt), desc(accessTokens.id))
		.all()
}

/** Returns the token itself; it is never retrievable again. */
export function createAccessToken(
	db: AppDb,
	ctx: AuthCtx,
	input: { name: string; write: boolean },
): { id: string; token: string } {
	const token = PREFIX + randomToken(32)
	return db.transaction((tx) => {
		const own = tx
			.select({ n: count() })
			.from(accessTokens)
			.where(eq(accessTokens.userId, ctx.userId))
			.get()
		if ((own?.n ?? 0) >= MAX_TOKENS_PER_USER) throw new HttpError(409, 'ACCESS_TOKEN_LIMIT')
		const { id } = tx
			.insert(accessTokens)
			.values({
				userId: ctx.userId,
				name: input.name,
				write: input.write,
				tokenHash: hashToken(token),
			})
			.returning({ id: accessTokens.id })
			.get()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'access_token.created',
			diff: { id, name: input.name, write: input.write },
		})
		return { id, token }
	})
}

/** Someone else's token answers like a missing one. */
export function revokeAccessToken(db: AppDb, ctx: AuthCtx, id: string) {
	db.transaction((tx) => {
		const row = tx
			.delete(accessTokens)
			.where(and(eq(accessTokens.id, id), eq(accessTokens.userId, ctx.userId)))
			.returning({ name: accessTokens.name, write: accessTokens.write })
			.get()
		if (!row) throw new HttpError(404, 'NOT_FOUND')
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'access_token.revoked',
			diff: { id, ...row },
		})
	})
}
