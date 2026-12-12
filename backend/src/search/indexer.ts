// Keeps items_fts (and items.name_sort) in step with the items, from
// application code. Every write path of the items, tags and
// item-types modules calls reindexItems / removeFromIndex inside its
// transaction. Index text and query go through the same normalizeSearchText
// (lowercase, ß -> ss, diacritics removed).
//
// Not indexed on purpose: names of referenced items (`item` fields). Indexing
// them would let a search for a private item's name find the items pointing at
// it, and would go stale when the referenced item is renamed.
import { eq, inArray, sql } from 'drizzle-orm'
import { flattenAttributesForSearch } from 'shared/src/item-types/display'
import { parseStoredFields } from 'shared/src/item-types/fields'
import { type EffectiveField, resolveFields } from 'shared/src/item-types/tree'
import { normalizeSearchText } from 'shared/src/normalize'
import type { DbOrTx } from '../db/client'
import { type Item, items, itemTags, itemTypes, tags, users } from '../db/schema'
import { itemsFts } from './fts'

const CHUNK = 400

export type SearchDocument = { name: string; description: string; tags: string; attrs: string }

/** The four indexed columns of one item. */
export function searchDocument(
	item: Pick<Item, 'name' | 'description' | 'attributes' | 'shortCode' | 'barcode'>,
	tagNames: readonly string[],
	fields: readonly EffectiveField[],
	userName: (id: string) => string | undefined,
): SearchDocument {
	const attrs = flattenAttributesForSearch(fields, item.attributes ?? {}, { userName })
	const codes = normalizeSearchText([item.shortCode ?? '', item.barcode ?? ''].join(' '))
	return {
		name: normalizeSearchText(item.name),
		description: normalizeSearchText(item.description ?? ''),
		tags: normalizeSearchText(tagNames.join(' ')),
		attrs: [attrs, codes].filter(Boolean).join(' '),
	}
}

type Resolver = {
	fieldsOf: (typeId: string) => EffectiveField[]
	userName: (id: string) => string | undefined
}

function makeResolver(db: DbOrTx): Resolver {
	const types = db
		.select({ id: itemTypes.id, parentId: itemTypes.parentId, fields: itemTypes.fields })
		.from(itemTypes)
		.all()
		.map((t) => ({ ...t, fields: parseStoredFields(t.fields) }))
	const cache = new Map<string, EffectiveField[]>()
	const names = new Map(
		db
			.select({ id: users.id, displayName: users.displayName })
			.from(users)
			.all()
			.map((u) => [u.id, u.displayName]),
	)
	return {
		fieldsOf: (typeId) => {
			let f = cache.get(typeId)
			if (!f) {
				f = resolveFields(types, typeId)
				cache.set(typeId, f)
			}
			return f
		},
		userName: (id) => names.get(id),
	}
}

/** Removes the items from the index (deleted items). */
export function removeFromIndex(db: DbOrTx, ids: readonly string[]) {
	if (!ids.length) return
	// FTS5 cannot index the item_id column. Delete the full set in one scan,
	// even when it exceeds SQLite's parameter limit.
	const matches =
		ids.length === 1
			? eq(itemsFts.itemId, ids[0]!)
			: sql`${itemsFts.itemId} in (select value from json_each(${JSON.stringify(ids)}))`
	db.delete(itemsFts).where(matches).run()
}

/**
 * (Re)writes the index rows of the given items from their current state, and
 * fixes their name_sort. Ids that no longer exist are removed from the index.
 */
export function reindexItems(db: DbOrTx, ids: readonly string[]) {
	const unique = [...new Set(ids)]
	removeFromIndex(db, unique)
	indexItems(db, unique)
}

/** The old rows have already been removed, either individually or by a full rebuild. */
function indexItems(db: DbOrTx, ids: readonly string[]) {
	if (!ids.length) return
	const r = makeResolver(db)
	const insert = db
		.insert(itemsFts)
		.values({
			itemId: sql.placeholder('itemId'),
			name: sql.placeholder('name'),
			description: sql.placeholder('description'),
			tags: sql.placeholder('tags'),
			attrs: sql.placeholder('attrs'),
		})
		.prepare()
	for (let i = 0; i < ids.length; i += CHUNK) {
		const part = ids.slice(i, i + CHUNK)
		const rows = db
			.select({
				id: items.id,
				typeId: items.typeId,
				name: items.name,
				nameSort: items.nameSort,
				description: items.description,
				attributes: items.attributes,
				shortCode: items.shortCode,
				barcode: items.barcode,
			})
			.from(items)
			.where(inArray(items.id, part))
			.all()
		const tagRows = db
			.select({ itemId: itemTags.itemId, name: tags.name })
			.from(itemTags)
			.innerJoin(tags, eq(tags.id, itemTags.tagId))
			.where(inArray(itemTags.itemId, part))
			.all()
		const tagsOf = new Map<string, string[]>()
		for (const t of tagRows) {
			const list = tagsOf.get(t.itemId)
			if (list) list.push(t.name)
			else tagsOf.set(t.itemId, [t.name])
		}
		for (const it of rows) {
			const doc = searchDocument(
				it,
				tagsOf.get(it.id) ?? [],
				r.fieldsOf(it.typeId),
				r.userName,
			)
			insert.run({ itemId: it.id, ...doc })
			if (it.nameSort !== doc.name)
				db.update(items).set({ nameSort: doc.name }).where(eq(items.id, it.id)).run()
		}
	}
}

/** Reindexes every item of these types (field labels or values changed). */
export function reindexItemsOfTypes(db: DbOrTx, typeIds: readonly string[]) {
	if (typeIds.length === 0) return
	const ids = db
		.select({ id: items.id })
		.from(items)
		.where(inArray(items.typeId, [...typeIds]))
		.all()
		.map((r) => r.id)
	reindexItems(db, ids)
}

/**
 * Reindexes the items whose attributes mention this user (values of `user`
 * fields are indexed by display name). Matches the id anywhere in the stored
 * attributes JSON (instr on the text: one scan of items, fine at household
 * scale); an id that happens to sit in another field only costs a needless
 * reindex. Returns the number of items reindexed.
 */
export function reindexItemsReferencingUser(db: DbOrTx, userId: string): number {
	const ids = db
		.select({ id: items.id })
		.from(items)
		.where(sql`instr(${items.attributes}, ${userId}) > 0`)
		.all()
		.map((r) => r.id)
	reindexItems(db, ids)
	return ids.length
}

/** Drops and rewrites the whole index. Returns the number of indexed items. */
export function rebuildSearchIndex(db: DbOrTx): number {
	return db.transaction((tx) => {
		tx.delete(itemsFts).run()
		const ids = tx
			.select({ id: items.id })
			.from(items)
			.all()
			.map((r) => r.id)
		indexItems(tx, ids)
		return ids.length
	})
}

/**
 * True when the index does not cover exactly the items (missing or extra
 * rows, duplicates) or some item lacks its name_sort.
 */
export function searchIndexOutOfStep(db: DbOrTx): boolean {
	// Equal cardinality plus full coverage rules out duplicates and extras.
	// EXCEPT builds a single set of ids and removes each indexed id from it.
	const [row] = db.all<{ stale: number }>(sql`
		select (select count(*) from ${items}) <> (select count(*) from ${itemsFts})
			or exists (select 1 from ${items} where ${items.nameSort} is null)
			or exists (select ${items.id} from ${items} except select ${itemsFts.itemId} from ${itemsFts})
			as stale`)
	return row?.stale === 1
}

/** Rebuilds the index when it is out of step. Returns true when it rebuilt. */
export function ensureSearchIndex(db: DbOrTx): boolean {
	if (!searchIndexOutOfStep(db)) return false
	rebuildSearchIndex(db)
	return true
}
