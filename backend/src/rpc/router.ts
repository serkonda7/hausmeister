// All RPC procedures, served at POST /api/rpc/<namespace>.<name> (body and answer: shared/src/rpc.ts); those declared `get: true` also at GET, without input.
// The UI's client (frontend/src/lib/rpc.ts) is typed from `AppRouter`; it imports nothing else from here.
import { type } from 'arktype'
import { Hono } from 'hono'
import { decodeRpc, encodeRpc } from 'shared/src/rpc'
import { adminRpc } from '../admin/rpc'
import { attachmentsRpc } from '../attachments/rpc'
import { authCtxFromRequest, HttpError, requireRole } from '../auth/context'
import { invitesRpc } from '../auth/invite-rpc'
import { authRpc } from '../auth/rpc'
import { contactsRpc } from '../contacts/rpc'
import { historyRpc } from '../history/rpc'
import type { AppEnv } from '../http/env'
import { errorResponse } from '../http/errors'
import { isbnRpc } from '../isbn/rpc'
import { itemTypesRpc } from '../item-types/rpc'
import { itemsRpc } from '../items/rpc'
import { loansRpc } from '../loans/rpc'
import { locationsRpc } from '../locations/rpc'
import { maintenanceRpc } from '../maintenance/rpc'
import { notificationsRpc } from '../notifications/rpc'
import { relationsRpc } from '../relations/rpc'
import { scanRpc } from '../scan/rpc'
import { searchRpc } from '../search/rpc'
import { stockRpc } from '../stock/rpc'
import { tagsRpc } from '../tags/rpc'
import { transfersRpc } from '../transfers/rpc'
import type { Procedure } from './procedure'

const router = {
	admin: adminRpc,
	attachments: attachmentsRpc,
	auth: authRpc,
	contacts: contactsRpc,
	history: historyRpc,
	invites: invitesRpc,
	isbn: isbnRpc,
	itemTypes: itemTypesRpc,
	items: itemsRpc,
	loans: loansRpc,
	maintenance: maintenanceRpc,
	locations: locationsRpc,
	notifications: notificationsRpc,
	relations: relationsRpc,
	scan: scanRpc,
	search: searchRpc,
	stock: stockRpc,
	tags: tagsRpc,
	transfers: transfersRpc,
}

export type AppRouter = typeof router

function findProcedure(path: string): Procedure<unknown, unknown> | undefined {
	const [ns, name, ...rest] = path.split('.')
	if (!ns || !name || rest.length) return undefined
	const group: Record<string, Procedure<unknown, unknown>> | undefined = Object.hasOwn(router, ns)
		? router[ns as keyof AppRouter]
		: undefined
	return group && Object.hasOwn(group, name) ? group[name] : undefined
}

/** Only the first issue goes back, like the services' parseInput (INVALID_INPUT:<path>: <message>). */
function invalidInput(
	issues: readonly { path: readonly PropertyKey[]; message: string }[],
): HttpError {
	const issue = issues[0]
	const where = issue?.path.length ? `${issue.path.map(String).join('.')}: ` : ''
	return new HttpError(422, `INVALID_INPUT:${where}${issue?.message ?? 'invalid'}`)
}

export const rpcRoutes = new Hono<AppEnv>().on(['GET', 'POST'], '/:path', async (c) => {
	const proc = findProcedure(c.req.param('path'))
	if (!proc) return c.json({ error: 'NOT_FOUND' }, 404)
	const isGet = c.req.method === 'GET'
	if (isGet && !proc.get) return c.json({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' })
	try {
		const ctx = await authCtxFromRequest(c.req.raw)
		if (!proc.public) {
			if (!ctx) throw new HttpError(401, 'Not authenticated')
			if (proc.roles) requireRole(ctx, ...proc.roles)
		}
		let data: unknown
		try {
			data = isGet ? undefined : decodeRpc(await c.req.text())
		} catch {
			throw new HttpError(422, 'INVALID_INPUT')
		}
		if (proc.input) {
			const parsed: unknown = proc.input(data)
			if (parsed instanceof type.errors) throw invalidInput(parsed.issues)
			data = parsed
		}
		const out = await proc.handler({ ctx, data, c } as never)
		return c.body(encodeRpc(out ?? null), 200, {
			'content-type': 'application/json',
			// Answers are per user: a GET must never come from an HTTP cache (the page's preload is held apart from it).
			...(isGet && { 'cache-control': 'no-store' }),
		})
	} catch (err) {
		return errorResponse(err)
	}
})
