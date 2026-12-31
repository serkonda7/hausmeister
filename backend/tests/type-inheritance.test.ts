import { expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { ADMIN_RIGHTS } from 'shared/src/roles/rights'
import { closeDatabase, openDatabase } from '../src/db/client'
import { items, itemTypes } from '../src/db/schema'
import { syncBuiltinTypes } from '../src/item-types/builtin'
import { getItemType, listItemTypes } from '../src/item-types/service'
import type { StarterTemplate } from '../src/item-types/templates'

test('subtypes inherit visible ISBN fields and migrate with their parent', () => {
	const db = openDatabase(':memory:')
	try {
		const ctx = { userId: 'test', admin: true, rights: ADMIN_RIGHTS }
		const book: StarterTemplate = {
			key: 'volume',
			name: 'Band',
			icon: 'book',
			tracking: 'individual',
			fields: [
				{ key: 'isbn', label: 'ISBN', kind: 'isbn' },
				{ key: 'year', label: 'Jahr', kind: 'text' },
			],
		}
		const child: StarterTemplate = {
			...book,
			key: 'novel',
			name: 'Roman',
			parentKey: book.key,
			fields: [{ key: 'author', label: 'Autor', kind: 'text' }],
		}
		syncBuiltinTypes(db, [book, child])
		const parent = listItemTypes(db, ctx).find((t) => t.name === book.name)!
		const novel = parent.children[0]!
		expect(novel.hasIsbn).toBe(true)
		const detail = getItemType(db, ctx, novel.id)
		expect(detail.ancestors).toEqual([{ id: parent.id, name: book.name }])
		expect(detail.effectiveFields.map((f) => [f.key, f.inherited])).toEqual([
			['isbn', true],
			['year', true],
			['author', false],
		])
		db.insert(items)
			.values([
				{ typeId: parent.id, name: 'A', attributes: { year: '1999' } },
				{ typeId: novel.id, name: 'B', attributes: { year: '2001', author: 'Ada' } },
			])
			.run()
		db.update(itemTypes)
			.set({ archivedAt: new Date() })
			.where(eq(itemTypes.id, parent.id))
			.run()
		const visible = listItemTypes(db, ctx, { includeArchived: false })
		expect(visible.find((t) => t.id === novel.id)?.hasIsbn).toBe(true)
		book.fields = [
			{ key: 'isbn', label: 'ISBN', kind: 'isbn', hidden: true },
			{ key: 'year', label: 'Jahr', kind: 'integer' },
		]
		expect(syncBuiltinTypes(db, [book, child]).updated).toEqual([book.key])
		expect(
			db.select({ attrs: items.attributes }).from(items).orderBy(items.name).all(),
		).toEqual([{ attrs: { year: 1999 } }, { attrs: { year: 2001, author: 'Ada' } }])
		expect(getItemType(db, ctx, novel.id).hasIsbn).toBe(false)
		expect(
			listItemTypes(db, ctx, { includeArchived: false }).find((t) => t.id === novel.id)
				?.hasIsbn,
		).toBe(false)
	} finally {
		closeDatabase(db)
	}
})
