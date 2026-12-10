// Typed RPC procedures: the app's server API for the UI.
//
//   export const contactsRpc = {
//     list: procedure({ roles: ['admin', 'member'] }, ({ ctx }) => listContacts(itemsDb(), ctx)),
//     create: procedure({ input: contactInput }, ({ ctx, data }) => createContact(itemsDb(), ctx, data)),
//   }
//
// Every procedure needs a signed-in, active user (401 otherwise) unless it says `public: true`; `roles` adds a 403 role check.
// `input` is validated before the handler runs (422 INVALID_INPUT).
// ./router.ts collects the feature maps and serves them at POST /api/rpc/<namespace>.<name>; the UI calls them through frontend/src/lib/rpc.ts with the same types.
import type { Context } from 'hono'
import type { z } from 'zod'
import type { AuthCtx, Role } from '../authz/ctx'
import type { AppEnv } from '../http/env'

type Schema = z.ZodType | undefined
type Data<S extends Schema> = S extends z.ZodType ? z.output<S> : undefined
type Input<S extends Schema> = S extends z.ZodType ? z.input<S> : undefined

type Args<S extends Schema, C> = { ctx: C; data: Data<S>; c: Context<AppEnv> }

export type Procedure<I, O> = {
	readonly input: z.ZodType | undefined
	readonly roles: readonly Role[] | undefined
	readonly public: boolean
	/** Called by ./router.ts with validated `data` and the `ctx` the options ask for. */
	readonly handler: (args: never) => unknown
	/** Type-only: what the client sends and gets back. */
	readonly types?: { input: I; output: O }
}

export function procedure<O, S extends Schema = undefined>(
	opts: { input?: S; roles?: readonly Role[]; public?: false },
	handler: (args: Args<S, AuthCtx>) => O,
): Procedure<Input<S>, Awaited<O>>
export function procedure<O, S extends Schema = undefined>(
	opts: { input?: S; public: true },
	handler: (args: Args<S, AuthCtx | null>) => O,
): Procedure<Input<S>, Awaited<O>>
export function procedure(
	opts: { input?: z.ZodType; roles?: readonly Role[]; public?: boolean },
	handler: (args: never) => unknown,
): Procedure<unknown, unknown> {
	return { input: opts.input, roles: opts.roles, public: opts.public ?? false, handler }
}

export const ok = { ok: true as const }
