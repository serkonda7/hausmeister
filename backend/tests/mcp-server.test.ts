import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { type } from 'arktype'
import { ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import { createAccessToken } from '../src/auth/access-tokens'
import { loadAuthCtx } from '../src/auth/users'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import { roles, users } from '../src/db/schema'
import { ItemsError } from '../src/items/errors'
import { handleMcp } from '../src/mcp/server'
import { tool } from '../src/mcp/tool'

const MODERN = '2026-07-28'
let db: AppDb
let admin: string
let reader: string
let readOnly: string
let writes = 0

beforeEach(() => {
	db = openDatabase(':memory:')
	writes = 0
	db.insert(roles)
		.values({
			id: 'test-role',
			name: 'Testrolle',
			items: 'read',
			map: 'none',
			types: 'none',
			lending: false,
			tags: false,
			links: false,
		})
		.run()
	for (const [id, role] of [
		['anna', ADMIN_ROLE_ID],
		['gast', 'test-role'],
	] as const)
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: id + '@example.org',
				role,
			})
			.run()
	const token = (user: string, write: boolean) =>
		createAccessToken(db, loadAuthCtx(db, user)!, { name: 'test', write }).token
	admin = token('anna', true)
	readOnly = token('anna', false)
	reader = token('gast', true)
})
afterEach(() => closeDatabase(db))

const noInput = type({})
const tools = [
	tool({
		name: 'echo',
		title: 'Echo',
		description: 'Returns its input.',
		input: type({ n: 'number' }),
		handler: ({ ctx, data }) => ({ n: data.n, user: ctx.userId }),
	}),
	tool({
		name: 'site',
		title: 'Ort',
		description: 'Needs the map.',
		input: noInput,
		needs: 'map.read',
		handler: () => ({
			at: new Date(0),
			map: new Map([['a', new Set([1, 2])]]),
		}),
	}),
	tool({
		name: 'save',
		title: 'Speichern',
		description: 'Writes.',
		input: noInput,
		write: true,
		idempotent: true,
		handler: () => {
			writes++
		},
	}),
	tool({
		name: 'conflict',
		title: 'Konflikt',
		description: 'Fails.',
		input: noInput,
		handler: async () => {
			throw new ItemsError(409, 'VERSION_CONFLICT')
		},
	}),
	tool({
		name: 'crash',
		title: 'Absturz',
		description: 'Fails unexpectedly.',
		input: noInput,
		handler: () => {
			throw new Error('secret detail')
		},
	}),
]

type Reply = { status: number; headers: Headers; body: any } // oxlint-disable-line typescript/no-explicit-any -- whatever the server sent

async function send(
	body: unknown,
	headers: Record<string, string> = {},
	token: string | null = admin,
): Promise<Reply> {
	const res = await handleMcp(
		db,
		new Request('http://localhost/api/mcp', {
			method: 'POST',
			headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers },
			body: typeof body === 'string' ? body : JSON.stringify(body),
		}),
		tools,
	)
	const raw = await res.text()
	return { status: res.status, headers: res.headers, body: raw ? JSON.parse(raw) : undefined }
}

const meta = {
	'io.modelcontextprotocol/protocolVersion': MODERN,
	'io.modelcontextprotocol/clientCapabilities': {},
}

function modern(
	method: string,
	params: Record<string, unknown> = {},
	token = admin,
	headers: Record<string, string> = {},
) {
	return send(
		{ jsonrpc: '2.0', id: 1, method, params: { _meta: meta, ...params } },
		{
			'mcp-protocol-version': MODERN,
			'mcp-method': method,
			...(typeof params.name === 'string' && { 'mcp-name': params.name }),
			...headers,
		},
		token,
	)
}

const legacy = (method: string, params?: object, token = admin) =>
	send(
		{ jsonrpc: '2.0', id: 'a', method, params },
		{ 'mcp-protocol-version': '2025-06-18' },
		token,
	)

const names = (r: Reply) => r.body.result.tools.map((t: { name: string }) => t.name)
const output = (r: Reply) => JSON.parse(r.body.result.content[0].text)

test('401 without a usable bearer token, before the body is read', async () => {
	for (const headers of [
		{},
		{ authorization: 'Bearer hm_wrong' },
		{ authorization: `Basic ${admin}` },
		{ cookie: 'better-auth.session_token=x' },
	]) {
		const r = await send('not json', headers, null)
		expect(r.status).toBe(401)
		expect(r.headers.get('www-authenticate')).toBe('Bearer')
	}
	const r = await send(
		{ jsonrpc: '2.0', id: 1, method: 'ping' },
		{ authorization: `bEARER ${admin}` },
		null,
	)
	expect(r.status).toBe(200)
})

test('modern discover, list and call', async () => {
	const discover = await modern('server/discover')
	expect(discover.status).toBe(200)
	expect(discover.body.result).toMatchObject({
		resultType: 'complete',
		supportedVersions: [MODERN],
		capabilities: { tools: {} },
		cacheScope: 'private',
		_meta: { 'io.modelcontextprotocol/serverInfo': { name: 'hausmeister' } },
	})
	expect(discover.body.result.instructions).toBeString()
	expect(discover.body.result.ttlMs).toBeNumber()

	const list = await modern('tools/list')
	expect(names(list)).toEqual(['echo', 'site', 'save', 'conflict', 'crash'])
	expect(list.body.result).toMatchObject({ resultType: 'complete', cacheScope: 'private' })
	expect(list.body.result.tools[0].inputSchema.type).toBe('object')
	expect(list.body.result.tools[2].annotations).toMatchObject({
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	})

	const call = await modern('tools/call', { name: 'echo', arguments: { n: 2 } })
	expect(call.body.result.resultType).toBe('complete')
	expect(call.body.result.isError).toBeUndefined()
	expect(call.body.result.structuredContent).toBeUndefined()
	expect(output(call)).toEqual({ n: 2, user: 'anna' })
})

test('modern header validation', async () => {
	const call = { name: 'echo', arguments: { n: 1 } }
	for (const headers of [
		{ 'mcp-name': 'save' },
		{ 'mcp-method': 'tools/list' },
		{ 'mcp-protocol-version': '2025-11-25' },
		{ 'mcp-name': '=?base64?%%?=' },
	]) {
		const r = await modern('tools/call', call, admin, headers)
		expect(r.status).toBe(400)
		expect(r.body).toMatchObject({ id: 1, error: { code: -32020 } })
	}
	const bare = await send({
		jsonrpc: '2.0',
		id: 1,
		method: 'tools/list',
		params: { _meta: meta },
	})
	expect(bare.body.error.code).toBe(-32020)
	const encoded = await modern('tools/call', call, admin, {
		'mcp-name': `=?base64?${btoa('echo')}?=`,
	})
	expect(encoded.status).toBe(200)
})

test('modern requests need their _meta fields', async () => {
	for (const _meta of [
		undefined,
		{ 'io.modelcontextprotocol/protocolVersion': MODERN },
		{ 'io.modelcontextprotocol/clientCapabilities': {} },
	]) {
		const r = await modern('tools/list', { _meta })
		expect(r.status).toBe(400)
		expect(r.body.error.code).toBe(-32602)
	}
})

test('unsupported version and unknown method', async () => {
	const old = await modern(
		'tools/list',
		{ _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } },
		admin,
		{ 'mcp-protocol-version': '1900-01-01' },
	)
	expect(old.status).toBe(400)
	expect(old.body.error).toMatchObject({ code: -32022, data: { requested: '1900-01-01' } })
	expect(old.body.error.data.supported).toContain(MODERN)

	const header = await send(
		{ jsonrpc: '2.0', id: 1, method: 'tools/list' },
		{ 'mcp-protocol-version': '1900-01-01' },
	)
	expect(header.status).toBe(400)

	for (const method of ['ping', 'initialize', 'resources/list']) {
		const r = await modern(method)
		expect(r.status).toBe(404)
		expect(r.body.error.code).toBe(-32601)
	}
	expect((await legacy('resources/list')).body.error.code).toBe(-32601)
})

test('legacy initialize, ping, list and call', async () => {
	const init = await send({
		jsonrpc: '2.0',
		id: 0,
		method: 'initialize',
		params: { protocolVersion: '2025-03-26', capabilities: {} },
	})
	expect(init.body).toMatchObject({
		id: 0,
		result: {
			protocolVersion: '2025-03-26',
			capabilities: { tools: {} },
			serverInfo: { name: 'hausmeister' },
		},
	})
	expect(init.headers.get('mcp-session-id')).toBeNull()
	expect(init.headers.get('content-type')).toStartWith('application/json')
	const unknown = await legacy('initialize', { protocolVersion: '2030-01-01' })
	expect(unknown.body.result.protocolVersion).toBe('2025-11-25')

	expect((await legacy('ping')).body).toEqual({ jsonrpc: '2.0', id: 'a', result: {} })
	const list = await legacy('tools/list')
	expect(names(list)).toHaveLength(5)
	expect(list.body.result.resultType).toBeUndefined()
	// 2025-03-26 clients send no version header.
	const call = await send({
		jsonrpc: '2.0',
		id: 2,
		method: 'tools/call',
		params: { name: 'echo', arguments: { n: 3 } },
	})
	expect(output(call).n).toBe(3)
})

test('notifications get 202 and run nothing', async () => {
	for (const method of ['notifications/initialized', 'tools/call']) {
		const r = await send({ jsonrpc: '2.0', method, params: { name: 'save' } })
		expect(r.status).toBe(202)
		expect(r.body).toBeUndefined()
	}
	expect(writes).toBe(0)
})

test('batches and malformed messages', async () => {
	expect((await send('{')).body.error.code).toBe(-32700)
	for (const body of [
		[{ jsonrpc: '2.0', id: 1, method: 'ping' }],
		{ id: 1, method: 'ping' },
		{ jsonrpc: '2.0', id: null, method: 'ping' },
		'null',
	]) {
		const r = await send(body)
		expect(r.status).toBe(400)
		expect(r.body.error.code).toBe(-32600)
	}
})

test('role and read-only token filter the list and refuse the call', async () => {
	expect(names(await legacy('tools/list', {}, readOnly))).toEqual([
		'echo',
		'site',
		'conflict',
		'crash',
	])
	expect(names(await modern('tools/list', {}, reader))).toEqual([
		'echo',
		'save',
		'conflict',
		'crash',
	])
	for (const [name, token] of [
		['save', readOnly],
		['site', reader],
	] as const) {
		const r = await modern('tools/call', { name }, token)
		expect(r.status).toBe(200)
		expect(r.body.result.isError).toBe(true)
	}
	expect(writes).toBe(0)
	const unknown = await legacy('tools/call', { name: 'nope' })
	expect(unknown.body.error.code).toBe(-32602)
})

test('tool errors: invalid input, HttpError, internal', async () => {
	const invalid = await legacy('tools/call', { name: 'echo', arguments: { n: 'x' } })
	expect(invalid.body.result.isError).toBe(true)
	expect(invalid.body.result.content[0].text).toContain('n: ')
	const missing = await legacy('tools/call', { name: 'echo' })
	expect(missing.body.result.isError).toBe(true)
	const array = await legacy('tools/call', { name: 'echo', arguments: [] })
	expect(array.body.error.code).toBe(-32602)

	const conflict = await legacy('tools/call', { name: 'conflict' })
	expect(conflict.body.result.isError).toBe(true)
	expect(conflict.body.result.content[0].text).toContain('VERSION_CONFLICT')

	const log = spyOn(console, 'error').mockImplementation(() => {})
	const crash = await legacy('tools/call', { name: 'crash' })
	expect(crash.body.result).toEqual({
		content: [{ type: 'text', text: 'INTERNAL' }],
		isError: true,
	})
	expect(log).toHaveBeenCalled()
	log.mockRestore()
})

test('Dates, Maps, Sets and undefined results survive', async () => {
	expect(output(await legacy('tools/call', { name: 'site' }))).toEqual({
		at: '1970-01-01T00:00:00.000Z',
		map: { a: [1, 2] },
	})
	expect(output(await legacy('tools/call', { name: 'save' }))).toEqual({ ok: true })
})

test('a client stuck in a loop is stopped, other users are not', async () => {
	// Its own user, because the limiter outlives a test.
	db.insert(users)
		.values({
			id: 'loop',
			username: 'loop',
			displayName: 'loop',
			authEmail: 'loop@example.org',
			role: ADMIN_ROLE_ID,
		})
		.run()
	const { token } = createAccessToken(db, loadAuthCtx(db, 'loop')!, { name: 'x', write: true })
	const save = async (bearer: string) => {
		const request = new Request('http://localhost/api/mcp', {
			method: 'POST',
			headers: { Authorization: `Bearer ${bearer}` },
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: { name: 'save' },
			}),
		})
		const { result } = await (await handleMcp(db, request, tools)).json()
		return result.isError === true
	}
	for (let i = 0; i < 240; i++) await save(token)
	expect(writes).toBe(240)
	expect(await save(token)).toBe(true)
	expect(writes).toBe(240)
	expect(await save(admin)).toBe(false)
})
