// All RPC procedures, served at POST /api/rpc/<namespace>.<name> (body and answer: shared/src/rpc.ts); those declared `get: true` also at GET, without input.
// The UI's client (frontend/src/lib/rpc.ts) is typed from `AppRouter`; it imports nothing else from here.
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { type } from 'arktype'
import { Hono } from 'hono'
import { decodeRpc, encodeRpc } from 'shared/src/rpc'
import { adminRpc } from '../admin/rpc'
import { attachmentsRpc } from '../attachments/rpc'
import { accessTokensRpc } from '../auth/access-tokens-rpc'
import { authCtxFromRequest } from '../auth/context'
import { invitesRpc } from '../auth/invite-rpc'
import { authRpc } from '../auth/rpc'
import { requireCan } from '../authz/actions'
import { bibliographyRpc } from '../bibliography/rpc'
import { contactsRpc } from '../contacts/rpc'
import { historyRpc } from '../history/rpc'
import type { AppEnv } from '../http/env'
import { errorResponse, HttpError } from '../http/errors'
import { isbnRpc } from '../isbn/rpc'
import { itemTypesRpc } from '../item-types/rpc'
import { invalidInput } from '../items/errors'
import { itemsRpc } from '../items/rpc'
import { loansRpc } from '../loans/rpc'
import { locationsRpc } from '../locations/rpc'
import { maintenanceRpc } from '../maintenance/rpc'
import { mapPinsRpc } from '../map-pins/rpc'
import { notificationsRpc } from '../notifications/rpc'
import { relationsRpc } from '../relations/rpc'
import { remindersRpc } from '../reminders/rpc'
import { savedFiltersRpc } from '../saved-filters/rpc'
import { scanRpc } from '../scan/rpc'
import { searchRpc } from '../search/rpc'
import { sharesRpc } from '../shares/rpc'
import { sitesRpc } from '../sites/rpc'
import { stockRpc } from '../stock/rpc'
import { tagsRpc } from '../tags/rpc'
import { transfersRpc } from '../transfers/rpc'
import type { Procedure } from './procedure'

const router = {
	accessTokens: accessTokensRpc,
	admin: adminRpc,
	attachments: attachmentsRpc,
	auth: authRpc,
	bibliography: bibliographyRpc,
	contacts: contactsRpc,
	history: historyRpc,
	invites: invitesRpc,
	isbn: isbnRpc,
	itemTypes: itemTypesRpc,
	items: itemsRpc,
	loans: loansRpc,
	maintenance: maintenanceRpc,
	locations: locationsRpc,
	mapPins: mapPinsRpc,
	notifications: notificationsRpc,
	relations: relationsRpc,
	reminders: remindersRpc,
	savedFilters: savedFiltersRpc,
	scan: scanRpc,
	search: searchRpc,
	shares: sharesRpc,
	sites: sitesRpc,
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

const gzipAsync = promisify(gzip)

/** Answers from here on are compressed: nothing in front of the app does it. Smaller ones fit into a packet or two. */
const GZIP_MIN_LENGTH = 2048

export const rpcRoutes = new Hono<AppEnv>().on(['GET', 'POST'], '/:path', async (c) => {
	const proc = findProcedure(c.req.param('path'))
	if (!proc) return c.json({ error: 'NOT_FOUND' }, 404)
	c.set('procedure', c.req.param('path'))
	const isGet = c.req.method === 'GET'
	if (isGet && !proc.get) return c.json({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' })
	try {
		const ctx = await authCtxFromRequest(c.req.raw)
		if (!proc.public) {
			if (!ctx) throw new HttpError(401, 'Not authenticated')
			if (proc.needs) requireCan(ctx, proc.needs)
		}
		let data: unknown
		try {
			data = isGet ? undefined : decodeRpc(await c.req.text())
		} catch {
			throw new HttpError(422, 'INVALID_INPUT')
		}
		if (proc.input) {
			const parsed: unknown = proc.input(data)
			if (parsed instanceof type.errors) throw invalidInput(parsed)
			data = parsed
		}
		const out = await proc.handler({ ctx, data, c } as never)
		const body = encodeRpc(out ?? null)
		const headers = {
			'content-type': 'application/json',
			vary: 'Accept-Encoding',
			// Answers are per user: a GET must never come from an HTTP cache (the page's preload is held apart from it).
			...(isGet && { 'cache-control': 'no-store' }),
		}
		if (body.length < GZIP_MIN_LENGTH || !c.req.header('accept-encoding')?.includes('gzip'))
			return c.body(body, 200, headers)
		// Off the main thread, so other requests go on meanwhile.
		const compressed = await gzipAsync(body, { level: 5 })
		return c.body(compressed, 200, { ...headers, 'content-encoding': 'gzip' })
	} catch (err) {
		return errorResponse(err)
	}
})
