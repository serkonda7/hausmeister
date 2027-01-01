import { afterEach, beforeEach, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import { resetUserPassword, setUserDisabled } from '../src/admin/users'
import {
	callerOfToken,
	createAccessToken,
	listAccessTokens,
	MAX_TOKENS_PER_USER,
	revokeAccessToken,
} from '../src/auth/access-tokens'
import type { AuthCtx } from '../src/authz'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import { accessTokens, events, users } from '../src/db/schema'

const anna: AuthCtx = { userId: 'anna', admin: true, rights: ADMIN_RIGHTS }
const ben: AuthCtx = { ...anna, userId: 'ben' }
let db: AppDb

beforeEach(() => {
	db = openDatabase(':memory:')
	for (const id of ['anna', 'ben'])
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: id + '@example.org',
				role: ADMIN_ROLE_ID,
			})
			.run()
})
afterEach(() => closeDatabase(db))

const create = (ctx = anna, write = false) => createAccessToken(db, ctx, { name: 'Claude', write })

test('a token resolves to its user and only its hash is stored', () => {
	const { token } = create()
	expect(token).toMatch(/^hm_[\w-]{43}$/)
	expect(callerOfToken(db, token)).toMatchObject({ ctx: { userId: 'anna' }, write: false })
	expect(callerOfToken(db, create(ben, true).token)).toMatchObject({
		ctx: { userId: 'ben' },
		write: true,
	})
	const stored = JSON.stringify([
		db.select().from(accessTokens).all(),
		db.select().from(events).all(),
	])
	expect(stored).not.toContain(token.slice(3))
	const [listed] = listAccessTokens(db, anna)
	expect(listed).toMatchObject({ name: 'Claude', write: false })
	expect(listed).not.toHaveProperty('tokenHash')
})

test('unknown and implausible tokens resolve to nothing', () => {
	create()
	for (const token of ['', 'hm_', 'x'.repeat(10_000), 'hm_' + 'a'.repeat(43)])
		expect(callerOfToken(db, token)).toBeNull()
})

test('last use is recorded at most every five minutes', () => {
	const { id, token } = create()
	const lastUsed = () => listAccessTokens(db, anna)[0]?.lastUsedAt?.getTime()
	const setLastUsed = (ms: number) =>
		db
			.update(accessTokens)
			.set({ lastUsedAt: new Date(ms) })
			.where(eq(accessTokens.id, id))
			.run()
	expect(lastUsed()).toBeUndefined()
	callerOfToken(db, token)
	expect(lastUsed()).toBeGreaterThan(Date.now() - 5000)

	const recent = Date.now() - 60_000
	setLastUsed(recent)
	callerOfToken(db, token)
	expect(lastUsed()).toBe(recent)

	setLastUsed(Date.now() - 6 * 60_000)
	callerOfToken(db, token)
	expect(lastUsed()).toBeGreaterThan(Date.now() - 5000)
})

test('revoking ends a token, but not someone else’s', () => {
	const { id, token } = create()
	expect(() => revokeAccessToken(db, ben, id)).toThrow('NOT_FOUND')
	expect(() => revokeAccessToken(db, anna, 'unknown')).toThrow('NOT_FOUND')
	expect(listAccessTokens(db, ben)).toEqual([])
	expect(callerOfToken(db, token)).not.toBeNull()
	revokeAccessToken(db, anna, id)
	expect(callerOfToken(db, token)).toBeNull()
	expect(
		db
			.select({ action: events.action })
			.from(events)
			.all()
			.map((e) => e.action),
	).toEqual(['access_token.created', 'access_token.revoked'])
})

test('a disabled user’s token resolves to nothing', () => {
	const { token } = create()
	db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, 'anna')).run()
	expect(callerOfToken(db, token)).toBeNull()
})

test('each user has a limited number of tokens', () => {
	for (let i = 0; i < MAX_TOKENS_PER_USER; i++) create()
	expect(() => create()).toThrow('ACCESS_TOKEN_LIMIT')
	expect(() => create(ben)).not.toThrow()
	expect(listAccessTokens(db, anna)).toHaveLength(MAX_TOKENS_PER_USER)
})

test('a password reset revokes that user’s tokens only', async () => {
	const own = create().token
	const other = create(ben).token
	await resetUserPassword(db, anna, { userId: 'ben', password: 'a-new-long-password' })
	expect(callerOfToken(db, other)).toBeNull()
	expect(callerOfToken(db, own)).not.toBeNull()
})

test('tokens stay revoked when a disabled user is enabled again', () => {
	const { token } = create(ben)
	setUserDisabled(db, anna, { userId: 'ben', disabled: true })
	setUserDisabled(db, anna, { userId: 'ben', disabled: false })
	expect(callerOfToken(db, token)).toBeNull()
})
