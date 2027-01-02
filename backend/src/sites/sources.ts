// The numbered sources of a site: each cites an entry of the bibliography, with
// the place in the work. Like parts, writing them doesn't touch the site's version.
// Sources from before the bibliography have their own text and url instead.
import { and, asc, eq } from 'drizzle-orm'
import { citationText } from 'shared/src/bibliography/citation'
import { citedNumbers } from 'shared/src/sites/citations'
import {
	type AddSourceInput,
	addSourceInput,
	byIdInput,
	type UpdateSourceInput,
	updateSourceInput,
} from 'shared/src/sites/inputs'
import type { SiteSourceRow } from 'shared/src/sites/types'
import { requireEntryForCtx } from '../authz/bibliography'
import type { AuthCtx } from '../authz/ctx'
import { visibleItemsWhere } from '../authz/predicates'
import { requireSiteChildForEdit, requireSiteForCtx } from '../authz/sites'
import { entryForUrl, insertEntry } from '../bibliography/service'
import type { AppDb, DbOrTx } from '../db/client'
import {
	bibliography,
	bibliographyDocuments,
	items,
	type Site,
	siteRevisions,
	siteSources,
} from '../db/schema'
import { ItemsError, parseInput } from '../items/errors'

const sourceRows = (db: DbOrTx, siteId: string) =>
	db
		.select({ source: siteSources, entry: bibliography, documentId: bibliographyDocuments.id })
		.from(siteSources)
		.leftJoin(bibliography, eq(bibliography.id, siteSources.entryId))
		.leftJoin(bibliographyDocuments, eq(bibliographyDocuments.entryId, bibliography.id))
		.where(eq(siteSources.siteId, siteId))
		.orderBy(asc(siteSources.number))
		.all()

const cited = ({ source: s, entry }: ReturnType<typeof sourceRows>[number]) => ({
	id: s.id,
	number: s.number,
	text: entry ? citationText(entry, s.pages) : (s.text ?? ''),
	url: entry ? entry.url : s.url,
})

/** For the public page: just the citations, nothing about the inventory. */
export const publicSourceList = (db: DbOrTx, siteId: string) => sourceRows(db, siteId).map(cited)

/** The caller has already been allowed to see the site. */
export function siteSourceList(db: DbOrTx, ctx: AuthCtx, siteId: string): SiteSourceRow[] {
	const itemOf = new Map(
		db
			.select({ sourceId: siteSources.id, id: items.id, name: items.name })
			.from(siteSources)
			.innerJoin(bibliography, eq(bibliography.id, siteSources.entryId))
			.innerJoin(items, eq(items.id, bibliography.itemId))
			.where(and(eq(siteSources.siteId, siteId), visibleItemsWhere(ctx)))
			.all()
			.map(({ sourceId, ...item }) => [sourceId, item] as const),
	)
	return sourceRows(db, siteId).map((row) => ({
		...cited(row),
		entryId: row.source.entryId,
		pages: row.source.pages,
		hasDocument: !!row.documentId,
		item: itemOf.get(row.source.id) ?? null,
	}))
}

/**
 * One more than any number in use: by a source, or cited in the usage history,
 * the article or an old version of it, so that a deleted source's citations never point elsewhere.
 */
function nextSourceNumber(db: DbOrTx, site: Site): number {
	const used = db
		.select({ number: siteSources.number })
		.from(siteSources)
		.where(eq(siteSources.siteId, site.id))
		.all()
		.map((s) => s.number)
	const revisions = db
		.select({ article: siteRevisions.article })
		.from(siteRevisions)
		.where(eq(siteRevisions.siteId, site.id))
		.all()
	const texts = [
		site.article,
		...site.timeline.map((e) => e.text),
		...revisions.map((r) => r.article),
	]
	let max = Math.max(0, ...used)
	for (const text of texts) {
		for (const number of citedNumbers(text)) max = Math.max(max, number)
	}
	return max + 1
}

/** The chosen entry, which the caller must see, or the new one. */
function citedEntry(
	tx: DbOrTx,
	ctx: AuthCtx,
	input: Pick<typeof addSourceInput.infer, 'entryId' | 'entry'>,
): string {
	if (!input.entryId === !input.entry)
		throw new ItemsError(422, 'INVALID_INPUT', 'either entryId or entry')
	return input.entry
		? insertEntry(tx, ctx, input.entry)
		: requireEntryForCtx(tx, ctx, input.entryId!).id
}

export function addSource(
	db: AppDb,
	ctx: AuthCtx,
	raw: AddSourceInput,
): { id: string; number: number } {
	const input = parseInput(addSourceInput, raw)
	return db.transaction((tx) => {
		const { site } = requireSiteForCtx(tx, ctx, input.siteId, 'edit')
		return tx
			.insert(siteSources)
			.values({
				siteId: site.id,
				number: nextSourceNumber(tx, site),
				entryId: citedEntry(tx, ctx, input),
				pages: input.pages ?? null,
			})
			.returning({ id: siteSources.id, number: siteSources.number })
			.get()
	})
}

/** Adds a source to the site, unless its address is already among them. Answers its number there. */
export function citeUrl(
	tx: DbOrTx,
	ctx: AuthCtx,
	siteId: string,
	source: { text: string; url: string | null },
): number {
	const { site } = requireSiteForCtx(tx, ctx, siteId, 'edit')
	const known =
		source.url &&
		sourceRows(tx, site.id)
			.map(cited)
			.find((row) => row.url === source.url)
	if (known) return known.number
	return tx
		.insert(siteSources)
		.values({
			siteId: site.id,
			number: nextSourceNumber(tx, site),
			entryId: entryForUrl(tx, ctx, source),
		})
		.returning({ number: siteSources.number })
		.get().number
}

function requireSourceForEdit(db: DbOrTx, ctx: AuthCtx, sourceId: string) {
	const source = db.select().from(siteSources).where(eq(siteSources.id, sourceId)).get()
	return requireSiteChildForEdit(db, ctx, source, 'SITE_SOURCE_NOT_FOUND')
}

/** Also gives a source from before the bibliography its entry; its own text and url then go. */
export function updateSource(db: AppDb, ctx: AuthCtx, raw: UpdateSourceInput): void {
	const input = parseInput(updateSourceInput, raw)
	db.transaction((tx) => {
		const source = requireSourceForEdit(tx, ctx, input.id)
		tx.update(siteSources)
			.set({
				entryId: citedEntry(tx, ctx, input),
				pages: input.pages ?? null,
				text: null,
				url: null,
			})
			.where(eq(siteSources.id, source.id))
			.run()
	})
}

export function deleteSource(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const source = requireSourceForEdit(tx, ctx, input.id)
		tx.delete(siteSources).where(eq(siteSources.id, source.id)).run()
	})
}
