// Procedures for the caller's own access tokens (account page). Session only, like every procedure:
// a token can't create or revoke tokens.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { createAccessToken, listAccessTokens, revokeAccessToken } from './access-tokens'

const name = type('string.trim').to('1 <= string <= 60')

export const accessTokensRpc = {
	list: procedure({}, ({ ctx }) => listAccessTokens(getDb(), ctx)),
	/** Throws ACCESS_TOKEN_LIMIT. */
	create: procedure({ input: type({ name, write: 'boolean' }) }, ({ ctx, data }) =>
		createAccessToken(getDb(), ctx, data),
	),
	revoke: procedure({ input: type({ id: 'string <= 100' }) }, ({ ctx, data }) => {
		revokeAccessToken(getDb(), ctx, data.id)
		return ok
	}),
}
