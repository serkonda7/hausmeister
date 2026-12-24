import { APIError, getOAuthState } from 'better-auth/api'
import { type GoogleOptions, verifyGoogleIdToken } from 'better-auth/social-providers'
import { and, eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { accounts } from '../db/schema'
import { claimInvite, InviteInvalidError } from './invites'
import { DISPLAY_NAME_MAX_LENGTH } from './users'

export function loginMethods(db: AppDb, userId: string) {
	const rows = db
		.select({ provider: accounts.providerId })
		.from(accounts)
		.where(eq(accounts.userId, userId))
		.all()
	return {
		password: rows.some((row) => row.provider === 'credential'),
		google: rows.some((row) => row.provider === 'google'),
	}
}

function rejectGoogle(): never {
	throw new APIError('FORBIDDEN', { code: 'GOOGLE_FAILED', message: 'Google sign-in failed' })
}

export function googleProvider(db: AppDb, clientId: string, clientSecret: string): GoogleOptions {
	return {
		clientId,
		clientSecret,
		prompt: 'select_account',
		includeGrantedScopes: false,
		disableSignUp: true,
		// This callback runs after the state check and code exchange, before Better Auth
		// looks up the account by Google sub. Only a usable invite can create that row.
		async getAccountFields(tokens) {
			const state = await getOAuthState()
			if (!tokens.idToken || !state) rejectGoogle()
			const profile = await verifyGoogleIdToken({ token: tokens.idToken, audience: clientId })
			if (!profile?.sub || profile.email_verified !== true || !profile.email) rejectGoogle()
			const token: unknown = state.invite
			if (token === undefined) return
			if (typeof token !== 'string' || state.link) rejectGoogle()
			const existing = db
				.select({ id: accounts.id })
				.from(accounts)
				.where(and(eq(accounts.providerId, 'google'), eq(accounts.accountId, profile.sub)))
				.get()
			if (existing) rejectGoogle()
			const username = `user_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`
			const name = typeof profile.name === 'string' ? profile.name.trim() : ''
			try {
				claimInvite(db, token, {
					username,
					displayUsername: username,
					displayName: name.slice(0, DISPLAY_NAME_MAX_LENGTH) || username,
					// Placeholders: claimInvite sets the invite's role and rights.
					role: 'guest',
					mapAccess: 'none',
					email: null,
					locale: 'de-DE',
					googleSubject: profile.sub,
				})
			} catch (error) {
				if (error instanceof InviteInvalidError) rejectGoogle()
				throw error
			}
			return undefined
		},
	}
}
