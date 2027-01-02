import { afterEach, beforeEach, expect, test } from 'bun:test'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import { bibliography, users } from '../src/db/schema'
import { extendSite, getSite, importSites, listSites } from '../src/sites/service'

const anna: AuthCtx = { userId: 'anna', admin: false, rights: ADMIN_RIGHTS }
const ben: AuthCtx = { ...anna, userId: 'ben' }
const source = { text: 'Mühle (lostplace.club)', url: 'https://lostplace.club/place.php?id=7' }
const mill = { name: 'Mühle', category: 'mill', lat: 49, lng: 12 } as const
let db: AppDb

beforeEach(() => {
	db = openDatabase(':memory:')
	for (const id of ['anna', 'ben'])
		db.insert(users)
			.values({
				id,
				username: id,
				displayName: id,
				authEmail: `${id}@example.org`,
				role: ADMIN_ROLE_ID,
			})
			.run()
})
afterEach(() => closeDatabase(db))

const onlySite = (ctx: AuthCtx) => listSites(db, ctx)[0]!.id

test('an import adds a source to an existing site, once', () => {
	importSites(db, anna, { sites: [mill] })
	const siteId = onlySite(anna)
	const input = { sites: [], updates: [{ siteId, source }] }

	expect(importSites(db, anna, input)).toEqual({ count: 0, updated: 1 })
	importSites(db, anna, input)

	const site = getSite(db, anna, { siteId })
	expect(site.sources.map((s) => [s.number, s.url])).toEqual([[1, source.url]])
	expect(site).toMatchObject({ name: 'Mühle', lat: 49, lng: 12 })
	expect(listSites(db, anna)).toHaveLength(1)
	expect(db.select().from(bibliography).all()).toHaveLength(1)
})

test("an import with someone else's private site changes nothing", () => {
	importSites(db, anna, { sites: [mill], visibility: 'private' })
	const updates = [{ siteId: onlySite(anna), source }]
	expect(() => importSites(db, ben, { sites: [mill], updates })).toThrow('SITE_NOT_FOUND')
	expect(listSites(db, ben)).toEqual([])
	expect(() => importSites(db, anna, { sites: [] })).toThrow('INVALID_INPUT')
})

test('a research adds sources under free numbers and lets the new texts cite them', () => {
	const known = { text: 'Chronik', url: 'https://example.org/chronik' }
	const article = 'Erbaut 1850[^1]'
	importSites(db, anna, { sites: [{ ...mill, article, sources: [known] }] })
	const siteId = onlySite(anna)
	// Added by someone else after the research began: number 2 is taken.
	importSites(db, ben, { sites: [], updates: [{ siteId, source }] })

	const input = {
		id: siteId,
		version: 1,
		condition: 'ruin' as const,
		article: `${article}, Brand 1920[^2], Abriss[^3]`,
		timeline: [{ date: '1920', text: 'Brand[^2]' }],
		sources: [
			{ number: 2, text: 'Zeitung', url: 'https://example.org/zeitung' },
			{ number: 3, text: 'Chronik', url: known.url },
		],
		parts: [{ name: 'Wehr', lat: 49, lng: 12 }],
	}
	expect(extendSite(db, ben, input)).toEqual({ version: 2 })

	const site = getSite(db, anna, { siteId })
	expect(site.sources.map((s) => [s.number, s.url])).toEqual([
		[1, known.url],
		[2, source.url],
		[3, 'https://example.org/zeitung'],
	])
	expect(site).toMatchObject({
		name: 'Mühle',
		condition: 'ruin',
		article: 'Erbaut 1850[^1], Brand 1920[^3], Abriss[^1]',
		timeline: [{ date: '1920', text: 'Brand[^3]' }],
		parts: [{ name: 'Wehr' }],
	})

	// Sent twice, or based on an old state: nothing is added again.
	expect(() => extendSite(db, ben, input)).toThrow('VERSION_CONFLICT')
	expect(getSite(db, anna, { siteId }).parts).toHaveLength(1)
})

test('a research cannot change what the caller may not edit', () => {
	importSites(db, anna, { sites: [mill], visibility: 'private' })
	const input = { id: onlySite(anna), version: 1, condition: 'ruin' as const }
	expect(() => extendSite(db, ben, input)).toThrow('SITE_NOT_FOUND')
	importSites(db, anna, { sites: [mill] })
	const reader: AuthCtx = { ...ben, rights: { ...ADMIN_RIGHTS, map: 'read' } }
	expect(() => extendSite(db, reader, { ...input, id: onlySite(ben) })).toThrow('SITE_FORBIDDEN')
})
