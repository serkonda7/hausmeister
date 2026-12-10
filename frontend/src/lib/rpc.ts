// Client for the backend's procedures (backend/src/rpc): `await rpc.items.get({ id })`.
// Typed from the backend's router, of which only the types are imported, so no server code reaches the bundle.
// A failed call throws `new Error(code)` (e.g. "VERSION_CONFLICT", "Not authenticated"); show it through runAction, which maps codes to German.

import type { Procedure } from 'backend/src/rpc/procedure'
import type { AppRouter } from 'backend/src/rpc/router'
import { decodeRpc, encodeRpc, RPC_PATH, type RpcErrorBody } from 'shared/src/rpc'

type Call<P> =
	P extends Procedure<infer I, infer O>
		? undefined extends I
			? (input?: I) => Promise<O>
			: (input: I) => Promise<O>
		: never

export type RpcClient = {
	[NS in keyof AppRouter]: { [P in keyof AppRouter[NS]]: Call<AppRouter[NS][P]> }
}

/** Output type of a procedure, e.g. `RpcOutput<'items', 'get'>`. */
export type RpcOutput<NS extends keyof AppRouter, P extends keyof AppRouter[NS]> =
	AppRouter[NS][P] extends Procedure<unknown, infer O> ? O : never

/** Input type of a procedure, e.g. `RpcInput<'items', 'update'>`. */
export type RpcInput<NS extends keyof AppRouter, P extends keyof AppRouter[NS]> =
	AppRouter[NS][P] extends Procedure<infer I, unknown> ? I : never

async function call(
	path: string,
	input: unknown,
	method: 'GET' | 'POST' = 'POST',
): Promise<unknown> {
	const res = await fetch(
		`${RPC_PATH}/${path}`,
		method === 'GET'
			? undefined
			: { method, headers: { 'content-type': 'application/json' }, body: encodeRpc(input) },
	)
	const text = await res.text()
	if (!res.ok) {
		let code = `HTTP_${res.status}`
		try {
			const body = JSON.parse(text) as Partial<RpcErrorBody>
			if (typeof body.error === 'string') code = body.error
		} catch {}
		throw new Error(code)
	}
	return decodeRpc(text)
}

export const rpc = new Proxy({} as RpcClient, {
	get: (_, ns: string) =>
		new Proxy(
			{},
			{ get: (_, name: string) => (input?: unknown) => call(`${ns}.${name}`, input) },
		),
})

/**
 * Calls a procedure declared `get: true` (no input) with a plain GET.
 * A bare `fetch(url)` matches index.html's `<link rel="preload" as="fetch" crossorigin>` of it, so the first call takes the answer the browser fetched while the app's code was still loading.
 */
export function rpcGet<NS extends keyof AppRouter, P extends keyof AppRouter[NS] & string>(
	ns: NS,
	name: P,
): Promise<RpcOutput<NS, P>> {
	return call(`${String(ns)}.${name}`, undefined, 'GET') as Promise<RpcOutput<NS, P>>
}
