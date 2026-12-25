// Typed RPC procedures: the app's server API for the UI.
//
//   export const contactsRpc = {
//     list: procedure({ needs: 'lending' }, ({ ctx }) => listContacts(itemsDb(), ctx)),
//     create: procedure({ input: contactInput }, ({ ctx, data }) => createContact(itemsDb(), ctx, data)),
//   }
//
// Every procedure needs a signed-in, active user (401 otherwise) unless it says `public: true`; `needs` adds a 403 check of what the caller's role allows (shared/src/roles/rights.ts).
// `input` is validated before the handler runs (422 INVALID_INPUT).
// `get: true` marks a read-only procedure without input that also answers GET, so index.html can preload it (auth.session); never set it on one that changes anything, since GETs skip the CSRF check.
// ./router.ts collects the feature maps and serves them at POST /api/rpc/<namespace>.<name>; the UI calls them through frontend/src/lib/rpc.ts with the same types.

import type { type } from 'arktype'
import type { Context } from 'hono'
import type { Action } from '../authz/actions'
import type { AuthCtx } from '../authz/ctx'
import type { AppEnv } from '../http/env'

type Schema = type.Any | undefined
type Data<S extends Schema> = S extends type.Any ? S['infer'] : undefined
type Input<S extends Schema> = S extends type.Any ? S['inferIn'] : undefined

type Args<S extends Schema, C> = { ctx: C; data: Data<S>; c: Context<AppEnv> }

export type Procedure<I, O> = {
	readonly input: type.Any | undefined
	readonly needs: Action | undefined
	readonly public: boolean
	readonly get: boolean
	/** Called by ./router.ts with validated `data` and the `ctx` the options ask for. */
	readonly handler: (args: never) => unknown
	/** Type-only: what the client sends and gets back. */
	readonly types?: { input: I; output: O }
}

export function procedure<O, S extends Schema = undefined>(
	opts: { input?: S; needs?: Action; public?: false; get?: boolean },
	handler: (args: Args<S, AuthCtx>) => O,
): Procedure<Input<S>, Awaited<O>>
export function procedure<O, S extends Schema = undefined>(
	opts: { input?: S; public: true; get?: boolean },
	handler: (args: Args<S, AuthCtx | null>) => O,
): Procedure<Input<S>, Awaited<O>>
export function procedure(
	opts: { input?: type.Any; needs?: Action; public?: boolean; get?: boolean },
	handler: (args: never) => unknown,
): Procedure<unknown, unknown> {
	if (opts.get && opts.input) throw new Error('A `get` procedure takes no input.')
	return {
		input: opts.input,
		needs: opts.needs,
		public: opts.public ?? false,
		get: opts.get ?? false,
		handler,
	}
}

export const ok = { ok: true as const }
