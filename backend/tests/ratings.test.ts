import { expect, test } from 'bun:test'
import { ADMIN_RIGHTS, ADMIN_ROLE_ID } from 'shared/src/roles/rights'
import { closeDatabase, openDatabase } from '../src/db/client'
import { items, itemTypes, users } from '../src/db/schema'
import { getItem, updateItem } from '../src/items/service'
import { searchFacets, searchItems } from '../src/search/query'
import { createShare, findShare, sharedContent } from '../src/shares/service'

test('ratings retain legacy scores and protect each author during item updates', async () => {
	const db = openDatabase(':memory:')
	try {
		const ctx = (userId: string) => ({ userId, admin: true, rights: ADMIN_RIGHTS })
		for (const id of ['anna', 'ben'])
			db.insert(users)
				.values({
					id,
					username: id,
					displayName: id,
					authEmail: id + '@example.org',
					role: ADMIN_ROLE_ID,
				})
				.run()
		const typeId = 'beer'
		const id = 'pils'
		db.insert(itemTypes)
			.values({
				id: typeId,
				name: 'Bier',
				tracking: 'stock',
				fields: [{ kind: 'rating', key: 'taste', label: 'Geschmack' }],
			})
			.run()
		db.insert(items)
			.values({ id, typeId, name: 'Pils', attributes: { taste: 3 } })
			.run()
		const detail = () => getItem(db, ctx('ben'), id)
		const save = (user: string, version: number, taste: unknown) =>
			updateItem(db, ctx(user), { id, version, attributes: { taste } })
		const anna = { userId: 'anna', score: 0, date: '2024-02-29', comment: 'Malzig' }
		const ben = { userId: 'ben', score: 5 }
		const legacy = { userId: null, score: 3 }
		expect(() => save('anna', 1, [{ ...anna, date: '2025-02-29' }])).toThrow()
		expect(() => save('anna', 1, [{ ...anna, score: 6 }])).toThrow()
		save('anna', 1, [anna])
		expect(() => save('ben', 1, [ben])).toThrow()
		save('ben', 2, [{ ...anna, score: 4 }, ben])
		expect(detail().item.attributes.taste).toEqual([legacy, anna, ben])
		expect(detail().references.users).toMatchObject({ anna: 'anna', ben: 'ben' })
		expect(searchFacets(db, ctx('ben'), { typeId }).attributes?.[0]?.range).toEqual({
			min: 0,
			max: 5,
		})
		const matches = (min: number, max: number) =>
			searchItems(db, ctx('ben'), { typeId, attributes: [{ key: 'taste', min, max }] }).total
		expect(matches(1, 2)).toBe(0)
		expect(matches(5, 5)).toBe(1)
		const now = new Date('2026-03-01T10:00:00Z')
		const link = await createShare(
			db,
			ctx('anna'),
			{ target: { kind: 'item', id }, showDetails: true, expiresOn: '2026-03-02' },
			'https://example.org',
			now,
		)
		const opened = findShare(db, link.url.split('/').at(-1)!, now)
		expect(opened).not.toBeNull()
		expect(sharedContent(db, opened!)).toMatchObject({
			details: { fields: [{ text: '3/5, 0/5, 5/5' }] },
		})
		save('anna', 3, [])
		expect(detail().item.attributes.taste).toEqual([legacy, ben])
		save('ben', 4, [])
		expect(detail().item.attributes.taste).toBe(3)
		expect(matches(3, 3)).toBe(1)
	} finally {
		closeDatabase(db)
	}
})
