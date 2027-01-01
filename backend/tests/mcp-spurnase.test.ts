import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { type } from 'arktype'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { closeDb, getDb } from '../src/db/client'
import { bibliographyDocuments, bibliographyPages, users } from '../src/db/schema'
import { getEnv } from '../src/env'
import { spurnaseTools } from '../src/mcp/tools/spurnase'

const anna: AuthCtx = { userId: 'anna', admin: false, rights: ADMIN_RIGHTS }
const ben: AuthCtx = { ...anna, userId: 'ben' }
const carl: AuthCtx = { userId: 'carl', admin: false, rights: { ...ADMIN_RIGHTS, map: 'none' } }

// getDb() is process-wide: a fresh in-memory database per test.
const databasePath = getEnv().DATABASE_PATH
beforeEach(() => {
	closeDb()
	getEnv().DATABASE_PATH = ':memory:'
	for (const id of ['anna', 'ben', 'carl'])
		getDb()
			.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: `${id}@example.org`,
				role: ADMIN_ROLE_ID,
			})
			.run()
})
afterAll(() => {
	closeDb()
	getEnv().DATABASE_PATH = databasePath
})

// As the server does it: validate, then call the handler.
// oxlint-disable-next-line typescript/no-explicit-any -- results differ per tool
async function call(name: string, ctx: AuthCtx, input: object = {}): Promise<any> {
	const tool = spurnaseTools.find((t) => t.name === name)!
	const data = tool.input(input)
	if (data instanceof type.errors) throw new Error(data.summary)
	return tool.handler({ ctx, data: data as never })
}

const mill = { name: 'Alte Mühle', category: 'mill', lat: 49, lng: 12 }

describe('declarations', () => {
	test('names, schemas and write flags', () => {
		const names = spurnaseTools.map((t) => t.name)
		expect(new Set(names).size).toBe(names.length)
		for (const t of spurnaseTools) {
			expect(t.name).toMatch(/^[a-z]+(_[a-z]+)*$/)
			expect(t.inputSchema.type).toBe('object')
			expect(t.write).toBe(/^(create|update|add|link)_/.test(t.name))
		}
		expect(names).toHaveLength(19)
		const update = spurnaseTools.find((t) => t.name === 'update_site')!
		expect(Object.keys(update.inputSchema.properties as object)).not.toContain('visibility')
	})
})

test('cite a work in a new site and find it again', async () => {
	const entry = await call('create_bibliography_entry', anna, {
		title: 'Ortschronik',
		author: 'Roth, Karl',
	})
	const { id: siteId } = await call('create_site', anna, mill)
	const source = await call('add_site_source', anna, { siteId, entryId: entry.id, pages: 'S. 1' })
	expect(source.number).toBe(1)
	const updated = await call('update_site', anna, {
		id: siteId,
		version: 1,
		article: 'Gebaut um 1890.[^1]',
		visibility: 'private',
	})
	expect(updated).toEqual({ version: 2 })
	const site = await call('get_site', anna, { siteId })
	expect(site).toMatchObject({ version: 2, level: 'manage', visibility: 'household' })
	expect(site.sources[0]).toMatchObject({ entryId: entry.id, pages: 'S. 1' })

	const list = await call('list_sites', anna, { q: 'ortschronik', category: 'mill' })
	expect(list).toMatchObject({ total: 1, matched: 1, omitted: 0 })
	expect(list.sites[0]).not.toHaveProperty('article')
	expect((await call('list_sites', anna, { q: 'nirgends' })).matched).toBe(0)

	const history = await call('get_site_history', anna, { siteId, version: 2 })
	expect(history).toMatchObject({ total: 1, article: 'Gebaut um 1890.[^1]' })

	await expect(
		call('update_site', anna, { id: siteId, version: 1, name: 'Neu' }),
	).rejects.toMatchObject({ status: 409 })

	const books = await call('list_bibliography', anna, { q: 'roth chronik' })
	expect(books.entries[0]).toMatchObject({ id: entry.id, version: 1, siteCount: 1 })
	await call('update_bibliography_entry', anna, { id: entry.id, version: 1, title: 'Chronik' })
	expect((await call('list_bibliography', anna)).entries[0]).toMatchObject({
		version: 2,
		author: null,
	})
	await call('update_site_source', anna, { id: source.id, entryId: entry.id })
	expect((await call('get_site', anna, { siteId })).sources[0].pages).toBeNull()
})

test('parts keep an omitted shape and show only its size', async () => {
	const { id: siteId } = await call('create_site', anna, mill)
	const points = [
		{ lat: 49, lng: 12 },
		{ lat: 49.001, lng: 12 },
	]
	const part = await call('add_site_part', anna, {
		siteId,
		name: 'Graben',
		lat: 49,
		lng: 12,
		note: 'alt',
		shape: { kind: 'line', points },
	})
	await call('update_site_part', anna, { id: part.id, name: 'Mühlgraben', lat: 49, lng: 12 })
	expect((await call('get_site', anna, { siteId })).parts[0]).toMatchObject({
		name: 'Mühlgraben',
		note: 'alt',
		shape: { kind: 'line', pointCount: 2 },
	})
})

test('private sites and missing map rights', async () => {
	const { id: siteId } = await call('create_site', anna, { ...mill, visibility: 'private' })
	expect((await call('list_sites', ben)).total).toBe(0)
	await expect(call('get_site', ben, { siteId })).rejects.toMatchObject({ status: 404 })

	await call('create_map_pin', anna, { name: 'Zuhause', icon: 'home', lat: 49, lng: 12 })
	expect((await call('list_sites', carl)).total).toBe(0)
	expect((await call('list_map_pins', carl)).total).toBe(0)
	expect((await call('list_bibliography', carl)).total).toBe(0)
	await expect(call('get_site', carl, { siteId })).rejects.toMatchObject({ status: 404 })
	await expect(call('create_site', carl, mill)).rejects.toMatchObject({ status: 403 })
})

test('create and update a map pin', async () => {
	const { id } = await call('create_map_pin', anna, {
		name: 'Zuhause',
		icon: 'home',
		lat: 49,
		lng: 12,
	})
	await call('update_map_pin', anna, { id, version: 1, name: 'Oma' })
	expect((await call('list_map_pins', anna)).pins).toMatchObject([
		{ id, name: 'Oma', icon: 'home', version: 2 },
	])
	await expect(call('update_map_pin', anna, { id, version: 1 })).rejects.toMatchObject({
		status: 409,
	})
})

test('a scanned document is read in pieces', async () => {
	const { id: entryId } = await call('create_bibliography_entry', anna, { title: 'Buch' })
	expect((await call('get_document', anna, { id: entryId })).document).toBeNull()
	const { id: documentId } = getDb()
		.insert(bibliographyDocuments)
		.values({ entryId, script: 'roman', pageCount: 5, createdBy: 'anna' })
		.returning({ id: bibliographyDocuments.id })
		.get()
	for (let number = 1; number <= 5; number++)
		getDb()
			.insert(bibliographyPages)
			.values({
				documentId,
				number,
				sha256: 'x',
				width: 1,
				height: 1,
				markdown: number === 4 ? 'a'.repeat(45_000) : `Seite ${number}`,
			})
			.run()
	const read = async (input: object) => {
		const r = await call('get_document', anna, { id: entryId, ...input })
		return [r.document.pages.map((p: { number: number }) => p.number), r.nextPage]
	}
	expect(await read({})).toEqual([[1, 2, 3], 4])
	// The long page would blow the budget after page 3, but comes whole when asked for first.
	expect(await read({ from: 3 })).toEqual([[3], 4])
	expect(await read({ from: 4 })).toEqual([[4], 5])
	expect(await read({ from: 5 })).toEqual([[5], null])
	await expect(call('get_document', ben, { id: entryId })).rejects.toMatchObject({ status: 404 })
})

test('a drawn part has its position from the shape', async () => {
	const { id: siteId } = await call('create_site', anna, mill)
	const points = [
		{ lat: 48, lng: 10 },
		{ lat: 48.2, lng: 10.2 },
	]
	const shape = { kind: 'line', points }
	await call('add_site_part', anna, { siteId, name: 'Graben', lat: 0, lng: 0, shape })
	const { parts } = await call('get_site', anna, { siteId })
	expect(parts[0].lat).toBeCloseTo(48.1)
	expect(parts[0].lng).toBeCloseTo(10.1)
})
