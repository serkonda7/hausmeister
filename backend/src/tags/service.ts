// Tags: list, and maintenance with the `tags` right (rename, recolour, merge, delete). Items get
// their tags through the item service (./core.ts). Every change
// that alters an item's tag set writes an item.updated event with a `tags`
// diff and reindexes the item; renames reindex the tagged items.
//
// Listing: whoever has the `tags` right sees every tag; others see the tags that are on at least one
// item they can see, plus unused tags (a tag name only used on someone's
// private items is that person's business). Counts only count visible items.
import { asc, count, eq, inArray, sql } from 'drizzle-orm'
import { idSchema, mergeTagsInput, updateTagInput } from 'shared/src/items/inputs'
import type { TagSummary } from 'shared/src/items/types'
import { can, visibleItemsWhere } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { items, itemTags, tags } from '../db/schema'
import { recordEvent } from '../history/record'
import { writeVersioned } from '../items/access'
import { ItemsError, parseInput } from '../items/errors'
import { reindexItems } from '../search/indexer'
import { itemIdsWithTags, itemTagNames, tagKey, tagVisibleWhere } from './core'

const tagNotFound = () => new ItemsError(404, 'TAG_NOT_FOUND')

function requireTagRight(ctx: AuthCtx) {
	if (!can(ctx, 'tags')) throw new ItemsError(403, 'TAG_FORBIDDEN')
}

export function listTags(db: AppDb, ctx: AuthCtx): TagSummary[] {
	const counts = new Map(
		db
			.select({ id: itemTags.tagId, n: count() })
			.from(itemTags)
			.innerJoin(items, eq(items.id, itemTags.itemId))
			.where(visibleItemsWhere(ctx))
			.groupBy(itemTags.tagId)
			.all()
			.map((r) => [r.id, r.n]),
	)
	return db
		.select({ id: tags.id, name: tags.name, color: tags.color })
		.from(tags)
		.where(tagVisibleWhere(ctx, db))
		.orderBy(asc(sql`${tags.name} collate nocase`))
		.all()
		.map((t) => ({ ...t, count: counts.get(t.id) ?? 0 }))
}

/**
 * Runs `change` on the tags of `itemIds`, then gives each item its version bump,
 * event and new index row.
 */
function changeTagsOf(tx: DbOrTx, ctx: AuthCtx, itemIds: readonly string[], change: () => void) {
	const before = new Map(itemIds.map((id) => [id, itemTagNames(tx, id)]))
	change()
	if (itemIds.length === 0) return
	const rows = tx
		.select({ id: items.id, version: items.version })
		.from(items)
		.where(inArray(items.id, [...itemIds]))
		.all()
	const versions = new Map(rows.map((r) => [r.id, r.version]))
	for (const id of itemIds) {
		writeVersioned(tx, id, versions.get(id)!, {})
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.updated',
			itemId: id,
			diff: { tags: { from: before.get(id) ?? [], to: itemTagNames(tx, id) } },
		})
	}
	reindexItems(tx, itemIds)
}

function requireTag(db: DbOrTx, id: string) {
	const t = db.select().from(tags).where(eq(tags.id, id)).get()
	if (!t) throw tagNotFound()
	return t
}

/** Admin. A name another tag already has (ignoring case) is TAG_NAME_TAKEN: merge instead. */
export function updateTag(db: AppDb, ctx: AuthCtx, raw: typeof updateTagInput.inferIn) {
	requireTagRight(ctx)
	const input = parseInput(updateTagInput, raw)
	db.transaction((tx) => {
		const t = requireTag(tx, input.id)
		if (t.name !== input.name) {
			const clash = tx
				.select({ id: tags.id, name: tags.name })
				.from(tags)
				.all()
				.some((o) => o.id !== t.id && tagKey(o.name) === tagKey(input.name))
			if (clash) throw new ItemsError(409, 'TAG_NAME_TAKEN')
			tx.update(tags).set({ name: input.name }).where(eq(tags.id, t.id)).run()
			recordEvent(tx, {
				actorId: ctx.userId,
				action: 'tag.renamed',
				diff: { tagId: t.id, name: { from: t.name, to: input.name } },
			})
			reindexItems(tx, itemIdsWithTags(tx, [t.id]))
		}
		if (t.color === input.color) return
		tx.update(tags).set({ color: input.color }).where(eq(tags.id, t.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'tag.recolored',
			diff: { tagId: t.id, color: { from: t.color, to: input.color } },
		})
	})
}

/** Admin: every item tagged `source` gets `target` instead; `source` is deleted. */
export function mergeTags(
	db: AppDb,
	ctx: AuthCtx,
	raw: { sourceId: string; targetId: string },
): { items: number } {
	requireTagRight(ctx)
	const input = parseInput(mergeTagsInput, raw)
	if (input.sourceId === input.targetId) throw new ItemsError(422, 'TAG_MERGE_SELF')
	return db.transaction((tx) => {
		const source = requireTag(tx, input.sourceId)
		const target = requireTag(tx, input.targetId)
		const affected = itemIdsWithTags(tx, [source.id])
		changeTagsOf(tx, ctx, affected, () => {
			for (const itemId of affected)
				tx.insert(itemTags).values({ itemId, tagId: target.id }).onConflictDoNothing().run()
			tx.delete(tags).where(eq(tags.id, source.id)).run()
		})
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'tag.merged',
			diff: {
				sourceId: source.id,
				sourceName: source.name,
				targetId: target.id,
				items: affected.length,
			},
		})
		return { items: affected.length }
	})
}

/** Admin: removes the tag from every item and deletes it. */
export function deleteTag(db: AppDb, ctx: AuthCtx, raw: { id: string }): { items: number } {
	requireTagRight(ctx)
	const id = parseInput(idSchema, raw?.id)
	return db.transaction((tx) => {
		const t = requireTag(tx, id)
		const affected = itemIdsWithTags(tx, [t.id])
		changeTagsOf(tx, ctx, affected, () => {
			tx.delete(tags).where(eq(tags.id, t.id)).run()
		})
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'tag.deleted',
			diff: { tagId: t.id, name: t.name, items: affected.length },
		})
		return { items: affected.length }
	})
}
