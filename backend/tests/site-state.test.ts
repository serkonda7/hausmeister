import { afterEach, beforeEach, expect, test } from 'bun:test'
import { isoDayInBerlin } from 'shared/src/format'
import { addDays } from 'shared/src/reminders'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import type { AuthCtx } from '../src/authz'
import { type AppDb, closeDatabase, openDatabase } from '../src/db/client'
import { users } from '../src/db/schema'
import { createShare, findShare, sharedContent } from '../src/shares/service'
import { addPart, updatePart } from '../src/sites/parts'
import {
	createSite,
	getSite,
	importSites,
	listSites,
	searchSites,
	updateSite,
} from '../src/sites/service'

const anna: AuthCtx = { userId: 'anna', admin: false, rights: ADMIN_RIGHTS }
const mill = { name: 'Mühle', category: 'mill', lat: 49, lng: 12 } as const
const state = {
	access: 'grounds',
	usage: 'vacant',
	hazards: ['munitions', 'collapse', 'munitions'],
	hazardNote: ' Dach eingestürzt ',
	security: ['alarm', 'cameras'],
	checkedOn: '2026-10-12',
} satisfies Partial<Parameters<typeof createSite>[2]>
let db: AppDb

beforeEach(() => {
	db = openDatabase(':memory:')
	db.insert(users)
		.values({
			id: 'anna',
			username: 'anna',
			displayName: 'Anna',
			authEmail: 'anna@example.org',
			role: ADMIN_ROLE_ID,
		})
		.run()
})
afterEach(() => closeDatabase(db))

test('create and patch the state of a site, lists in constant order', () => {
	const { id } = createSite(db, anna, { ...mill, ...state })
	const stored = {
		access: 'grounds',
		usage: 'vacant',
		hazards: ['collapse', 'munitions'],
		hazardNote: 'Dach eingestürzt',
		security: ['cameras', 'alarm'],
		checkedOn: '2026-10-12',
	}
	expect(getSite(db, anna, { siteId: id })).toMatchObject(stored)
	expect(searchSites(db, anna, { q: 'eingesturzt' })).toEqual([id])

	updateSite(db, anna, { id, version: 1, name: 'Neu' })
	expect(getSite(db, anna, { siteId: id })).toMatchObject(stored)

	updateSite(db, anna, {
		id,
		version: 2,
		usage: null,
		hazards: [],
		hazardNote: '',
		security: ['none'],
		checkedOn: null,
	})
	expect(getSite(db, anna, { siteId: id })).toMatchObject({
		usage: null,
		hazards: [],
		hazardNote: null,
		security: ['none'],
		checkedOn: null,
	})
})

test('invalid state is rejected', () => {
	for (const bad of [
		{ security: ['none', 'cameras'] },
		{ hazards: ['flood'] },
		{ checkedOn: '2026-02-30' },
		{ hazardNote: 'x'.repeat(301) },
	])
		expect(() => createSite(db, anna, { ...mill, ...(bad as object) })).toThrow('INVALID_INPUT')
	expect(listSites(db, anna)).toEqual([])
})

test('list hazards include those of the parts; parts keep omitted values', () => {
	const { id: siteId } = createSite(db, anna, { ...mill, hazards: ['pollutants'] })
	const at = { name: 'Schacht', lat: 49, lng: 12 }
	const { id } = addPart(db, anna, {
		siteId,
		...at,
		access: 'closed',
		hazards: ['fall', 'collapse'],
	})
	expect(listSites(db, anna)[0]).toMatchObject({
		usage: null,
		hazards: ['collapse', 'fall', 'pollutants'],
	})
	expect(getSite(db, anna, { siteId }).hazards).toEqual(['pollutants'])

	updatePart(db, anna, { id, ...at })
	const part = () => getSite(db, anna, { siteId }).parts[0]
	expect(part()).toMatchObject({ access: 'closed', hazards: ['collapse', 'fall'] })
	updatePart(db, anna, { id, ...at, access: null, hazards: [] })
	expect(part()).toMatchObject({ access: null, hazards: [] })
})

test('a public link shows hazards but never surveillance', async () => {
	const { id } = createSite(db, anna, { ...mill, ...state })
	addPart(db, anna, { siteId: id, name: 'Tor', lat: 49, lng: 12, access: 'free' })
	const { url } = await createShare(
		db,
		anna,
		{ target: { kind: 'site', id }, expiresOn: addDays(isoDayInBerlin(new Date()), 1) },
		'https://x',
	)
	const content = sharedContent(db, findShare(db, url.split('/').at(-1)!)!)
	expect(content).toMatchObject({
		usage: 'vacant',
		hazards: ['collapse', 'munitions'],
		hazardNote: 'Dach eingestürzt',
		checkedOn: '2026-10-12',
		parts: [{ access: 'free', hazards: [] }],
	})
	expect(content).not.toHaveProperty('security')
	expect(JSON.stringify(content)).not.toMatch(/security|cameras|alarm/)
})

test('an import takes the state of sites and parts', () => {
	importSites(db, anna, {
		sites: [
			{
				...mill,
				...state,
				parts: [
					{ name: 'A', lat: 49, lng: 12, access: 'guided', hazards: ['fire_damage'] },
					{ name: 'B', lat: 49, lng: 12 },
				],
			},
		],
	})
	const site = getSite(db, anna, { siteId: listSites(db, anna)[0]!.id })
	expect(site).toMatchObject({ usage: 'vacant', security: ['cameras', 'alarm'] })
	expect(site.parts).toMatchObject([
		{ access: 'guided', hazards: ['fire_damage'] },
		{ access: null, hazards: [] },
	])
})
