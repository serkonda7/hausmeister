// The bibliography: works and web pages the sites cite, each kept once.
// The citations themselves: sites/sources.ts. Who may do what: authz/bibliography.ts.
import { and, asc, eq, isNotNull } from 'drizzle-orm'
import {
	type CreateEntryInput,
	createEntryInput,
	entryIdInput,
	type UpdateEntryInput,
	updateEntryInput,
} from 'shared/src/bibliography/inputs'
import type { EntryRow } from 'shared/src/bibliography/types'
import {
	canCreateEntry,
	canEditDocument,
	editableEntriesWhere,
	requireEntryForCtx,
	visibleEntriesWhere,
} from '../authz/bibliography'
import type { AuthCtx } from '../authz/ctx'
import { requireItemForCtx } from '../authz/load'
import { visibleItemsWhere } from '../authz/predicates'
import { visibleSitesWhere } from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import { bibliography, bibliographyDocuments, items, sites, siteSources } from '../db/schema'
import { conflict, ItemsError, parseInput } from '../items/errors'
import { kickJobWorker } from '../jobs/worker'
import { documentSummaries, enqueueFolder, removeDocument } from './documents'

export function listEntries(db: AppDb, ctx: AuthCtx): EntryRow[] {
	const rows = db
		.select({
			entry: bibliography,
			itemId: items.id,
			itemName: items.name,
			documentCreatedBy: bibliographyDocuments.createdBy,
		})
		.from(bibliography)
		.leftJoin(items, and(eq(items.id, bibliography.itemId), visibleItemsWhere(ctx)))
		.leftJoin(bibliographyDocuments, eq(bibliographyDocuments.entryId, bibliography.id))
		.where(visibleEntriesWhere(ctx))
		.all()
	const editable = new Set(
		db
			.select({ id: bibliography.id })
			.from(bibliography)
			.where(editableEntriesWhere(ctx))
			.all()
			.map((e) => e.id),
	)
	const citing = new Map<string, EntryRow['sites']>()
	for (const { entryId, ...site } of db
		.selectDistinct({
			entryId: siteSources.entryId,
			id: sites.id,
			name: sites.name,
			category: sites.category,
		})
		.from(siteSources)
		.innerJoin(sites, eq(sites.id, siteSources.siteId))
		.where(and(isNotNull(siteSources.entryId), visibleSitesWhere(ctx)))
		.orderBy(asc(sites.name), asc(sites.id))
		.all()) {
		const list = citing.get(entryId!)
		if (list) list.push(site)
		else citing.set(entryId!, [site])
	}
	const documents = documentSummaries(db)
	return rows
		.map(({ entry: e, itemId, itemName, documentCreatedBy }) => {
			const document = documents.get(e.id)
			return {
				id: e.id,
				version: e.version,
				title: e.title,
				subtitle: e.subtitle,
				author: e.author,
				publisher: e.publisher,
				year: e.year,
				url: e.url,
				item: itemId && itemName ? { id: itemId, name: itemName } : null,
				canEdit: editable.has(e.id),
				document: document
					? {
							...document,
							canEdit: canEditDocument(ctx, e, { createdBy: documentCreatedBy }),
						}
					: null,
				sites: citing.get(e.id) ?? [],
			}
		})
		.sort(
			(a, b) =>
				(a.author ?? a.title).localeCompare(b.author ?? b.title, 'de') ||
				a.title.localeCompare(b.title, 'de'),
		)
}

/** Inside the caller's transaction. */
export function insertEntry(
	tx: DbOrTx,
	ctx: AuthCtx,
	input: typeof createEntryInput.infer,
): string {
	if (!canCreateEntry(ctx)) throw new ItemsError(403, 'BIBLIOGRAPHY_FORBIDDEN')
	if (input.itemId) requireItemForCtx(tx, ctx, input.itemId)
	return tx
		.insert(bibliography)
		.values({
			title: input.title,
			subtitle: input.subtitle ?? null,
			author: input.author ?? null,
			publisher: input.publisher ?? null,
			year: input.year ?? null,
			url: input.url ?? null,
			itemId: input.itemId ?? null,
			createdBy: ctx.userId,
		})
		.returning({ id: bibliography.id })
		.get().id
}

/** The oldest entry with this address the caller can see, or a new one. */
export function entryForUrl(
	tx: DbOrTx,
	ctx: AuthCtx,
	source: { text: string; url: string | null },
): string {
	const known =
		source.url &&
		tx
			.select({ id: bibliography.id })
			.from(bibliography)
			.where(and(eq(bibliography.url, source.url), visibleEntriesWhere(ctx)))
			.orderBy(asc(bibliography.id))
			.limit(1)
			.get()
	return known ? known.id : insertEntry(tx, ctx, { title: source.text, url: source.url })
}

export function createEntry(db: AppDb, ctx: AuthCtx, raw: CreateEntryInput): { id: string } {
	const input = parseInput(createEntryInput, raw)
	return db.transaction((tx) => ({ id: insertEntry(tx, ctx, input) }))
}

export function updateEntry(db: AppDb, ctx: AuthCtx, raw: UpdateEntryInput): void {
	const input = parseInput(updateEntryInput, raw)
	db.transaction((tx) => {
		const entry = requireEntryForCtx(tx, ctx, input.id, 'edit')
		if (entry.version !== input.version) throw conflict()
		const itemId = input.itemId === undefined ? entry.itemId : input.itemId
		if (itemId && itemId !== entry.itemId) requireItemForCtx(tx, ctx, itemId)
		tx.update(bibliography)
			.set({
				title: input.title,
				subtitle: input.subtitle ?? null,
				author: input.author ?? null,
				publisher: input.publisher ?? null,
				year: input.year ?? null,
				url: input.url ?? null,
				itemId,
				version: entry.version + 1,
				updatedAt: new Date(),
			})
			.where(eq(bibliography.id, entry.id))
			.run()
		// Its files carry the citation.
		const document = documentSummaries(tx, entry.id).get(entry.id)
		if (document) enqueueFolder(tx, document.id)
	})
	kickJobWorker()
}

/** Only an entry no site cites, hidden ones included. Its scanned copy goes with it. */
export function deleteEntry(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(entryIdInput, raw)
	db.transaction((tx) => {
		const entry = requireEntryForCtx(tx, ctx, input.id, 'edit')
		const cited = tx
			.select({ id: siteSources.id })
			.from(siteSources)
			.where(eq(siteSources.entryId, entry.id))
			.limit(1)
			.get()
		if (cited) throw new ItemsError(409, 'BIBLIOGRAPHY_IN_USE')
		removeDocument(tx, entry.id)
		tx.delete(bibliography).where(eq(bibliography.id, entry.id)).run()
	})
	kickJobWorker()
}
