// Historic sites: list, detail, article with revisions, sharing and linked
// inventory items. Photos: ./photos.ts, sources: ./sources.ts.
// Who may do what: authz/sites.ts.
//
// Site writes pass the `version` they read (VERSION_CONFLICT on mismatch).
// Sources, parts, photos and links don't touch it.
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { foldSearchText, normalizeSearchText } from 'shared/src/normalize'
import { renumberCitations } from 'shared/src/sites/citations'
import { SITE_HAZARDS } from 'shared/src/sites/constants'
import {
	type CreateSiteInput,
	createSiteInput,
	type ExtendSiteInput,
	extendSiteInput,
	type ImportSitesInput,
	importSitesInput,
	restoreRevisionInput,
	searchSitesInput,
	siteIdInput,
	siteItemInput,
	siteRefInput,
	type UpdateSiteInput,
	updateSiteInput,
} from 'shared/src/sites/inputs'
import type { SiteDetail, SiteListRow, SiteRevisionRow } from 'shared/src/sites/types'
import { enqueueBlobGc } from '../attachments/gc'
import type { AuthCtx } from '../authz/ctx'
import { requireItemForCtx } from '../authz/load'
import { visibleItemsWhere } from '../authz/predicates'
import { canCreateSite, requireSiteForCtx, visibleSitesWhere } from '../authz/sites'
import { entryForUrl } from '../bibliography/service'
import type { AppDb, DbOrTx } from '../db/client'
import {
	bibliography,
	items,
	itemTypes,
	type Site,
	siteItems,
	siteParts,
	sitePhotos,
	siteRevisions,
	sites,
	siteSources,
	users,
} from '../db/schema'
import { conflict, ItemsError, parseInput } from '../items/errors'
import { kickJobWorker } from '../jobs/worker'
import { insertPart, sitePartList } from './parts'
import { photoOrder, photoRow, sitePhotoList } from './photos'
import { citeUrl, siteSourceList } from './sources'

export function listSites(db: AppDb, ctx: AuthCtx): SiteListRow[] {
	const visibleIds = db.select({ id: sites.id }).from(sites).where(visibleSitesWhere(ctx))
	// Not the whole rows: the articles are most of the table.
	const rows = db
		.select({
			id: sites.id,
			name: sites.name,
			aliases: sites.aliases,
			category: sites.category,
			lat: sites.lat,
			lng: sites.lng,
			condition: sites.condition,
			access: sites.access,
			usage: sites.usage,
			hazards: sites.hazards,
			unconfirmed: sites.unconfirmed,
			summary: sites.summary,
			updatedAt: sites.updatedAt,
		})
		.from(sites)
		.where(visibleSitesWhere(ctx))
		.all()

	const covers = new Map<string, string>()
	for (const p of db
		.select({ id: sitePhotos.id, siteId: sitePhotos.siteId })
		.from(sitePhotos)
		.where(inArray(sitePhotos.siteId, visibleIds))
		.orderBy(asc(sitePhotos.siteId), ...photoOrder)
		.all()) {
		if (!covers.has(p.siteId)) covers.set(p.siteId, p.id)
	}

	const partHazards = new Map<string, Set<string>>()
	for (const p of db
		.select({ siteId: siteParts.siteId, hazards: siteParts.hazards })
		.from(siteParts)
		.where(inArray(siteParts.siteId, visibleIds))
		.all()) {
		const set = partHazards.get(p.siteId) ?? new Set()
		for (const h of p.hazards) set.add(h)
		partHazards.set(p.siteId, set)
	}

	return rows
		.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		.map(({ updatedAt, ...s }) => ({
			...s,
			hazards: SITE_HAZARDS.filter(
				(h) => s.hazards.includes(h) || partHazards.get(s.id)?.has(h),
			),
			coverPhotoId: covers.get(s.id) ?? null,
			updatedAt,
		}))
}

/**
 * Ids of the visible sites whose texts contain every word of `q`, ignoring case
 * and accents. SQL alone decides what is visible; the words are matched in JS,
 * since a family's map has few enough entries to read them all.
 */
export function searchSites(db: AppDb, ctx: AuthCtx, raw: { q: string }): string[] {
	// NFKC here and below, so that "m2" finds "m²".
	const words = normalizeSearchText(parseInput(searchSitesInput, raw).q.normalize('NFKC'))
		.split(' ')
		.filter(Boolean)
	// Only accents: an empty search would match everything.
	if (!words.length) return []
	const visibleIds = db.select({ id: sites.id }).from(sites).where(visibleSitesWhere(ctx))

	const texts = new Map<string, (string | null)[]>()
	for (const { id, facts, timeline, ...own } of db
		.select({
			id: sites.id,
			name: sites.name,
			aliases: sites.aliases,
			summary: sites.summary,
			article: sites.article,
			built: sites.built,
			usedUntil: sites.usedUntil,
			accessNote: sites.accessNote,
			hazardNote: sites.hazardNote,
			facts: sites.facts,
			timeline: sites.timeline,
		})
		.from(sites)
		.where(visibleSitesWhere(ctx))
		.all()) {
		texts.set(id, [
			...Object.values(own),
			...facts.flatMap((f) => [f.label, f.value]),
			...timeline.flatMap((e) => [e.date, e.text]),
		])
	}
	for (const p of db
		.select({ siteId: sitePhotos.siteId, caption: sitePhotos.caption, group: sitePhotos.group })
		.from(sitePhotos)
		.where(inArray(sitePhotos.siteId, visibleIds))
		.all()) {
		texts.get(p.siteId)?.push(p.caption, p.group)
	}
	for (const { siteId, ...source } of db
		.select({
			siteId: siteSources.siteId,
			text: siteSources.text,
			title: bibliography.title,
			author: bibliography.author,
			publisher: bibliography.publisher,
			year: bibliography.year,
		})
		.from(siteSources)
		.leftJoin(bibliography, eq(bibliography.id, siteSources.entryId))
		.where(inArray(siteSources.siteId, visibleIds))
		.all()) {
		texts.get(siteId)?.push(...Object.values(source))
	}
	for (const p of db
		.select({ siteId: siteParts.siteId, name: siteParts.name, note: siteParts.note })
		.from(siteParts)
		.where(inArray(siteParts.siteId, visibleIds))
		.all()) {
		texts.get(p.siteId)?.push(p.name, p.note)
	}

	return [...texts]
		.filter(([, parts]) => {
			const text = foldSearchText(parts.filter(Boolean).join(' ').normalize('NFKC'))
			return words.every((w) => text.includes(w))
		})
		.map(([id]) => id)
}

export function getSite(db: AppDb, ctx: AuthCtx, raw: { siteId: string }): SiteDetail {
	const { siteId } = parseInput(siteIdInput, raw)
	const { site: s, level } = requireSiteForCtx(db, ctx, siteId)
	const photos = sitePhotoList(db, s.id)
	const linked = db
		.select({
			id: items.id,
			name: items.name,
			typeName: itemTypes.name,
			typeIcon: itemTypes.icon,
		})
		.from(siteItems)
		.innerJoin(items, eq(items.id, siteItems.itemId))
		.innerJoin(itemTypes, eq(itemTypes.id, items.typeId))
		.where(and(eq(siteItems.siteId, s.id), visibleItemsWhere(ctx)))
		.orderBy(asc(items.nameSort), asc(items.id))
		.all()
	return {
		id: s.id,
		version: s.version,
		level,
		name: s.name,
		aliases: s.aliases,
		category: s.category,
		lat: s.lat,
		lng: s.lng,
		condition: s.condition,
		access: s.access,
		accessNote: s.accessNote,
		heritage: s.heritage,
		usage: s.usage,
		hazards: s.hazards,
		hazardNote: s.hazardNote,
		security: s.security,
		checkedOn: s.checkedOn,
		built: s.built,
		usedUntil: s.usedUntil,
		facts: s.facts,
		timeline: s.timeline,
		summary: s.summary,
		article: s.article,
		unconfirmed: s.unconfirmed,
		visibility: s.visibility,
		createdAt: s.createdAt,
		updatedAt: s.updatedAt,
		photos: photos.map(photoRow),
		parts: sitePartList(db, s.id),
		sources: siteSourceList(db, ctx, s.id),
		items: linked,
	}
}

function addRevision(db: DbOrTx, ctx: AuthCtx, siteId: string, version: number, article: string) {
	db.insert(siteRevisions).values({ siteId, version, article, createdBy: ctx.userId }).run()
}

function insertSite(tx: DbOrTx, ctx: AuthCtx, input: typeof createSiteInput.infer): string {
	const { id, version } = tx
		.insert(sites)
		.values({
			name: input.name,
			aliases: input.aliases ?? null,
			category: input.category,
			lat: input.lat,
			lng: input.lng,
			condition: input.condition ?? null,
			access: input.access ?? null,
			accessNote: input.accessNote ?? null,
			heritage: input.heritage ?? null,
			usage: input.usage ?? null,
			hazards: input.hazards ?? [],
			hazardNote: input.hazardNote ?? null,
			security: input.security ?? [],
			checkedOn: input.checkedOn ?? null,
			built: input.built ?? null,
			usedUntil: input.usedUntil ?? null,
			facts: input.facts ?? [],
			timeline: input.timeline ?? [],
			summary: input.summary ?? null,
			article: input.article ?? '',
			unconfirmed: input.unconfirmed ?? false,
			visibility: input.visibility ?? 'household',
			createdBy: ctx.userId,
		})
		.returning({ id: sites.id, version: sites.version })
		.get()
	if (input.article) addRevision(tx, ctx, id, version, input.article)
	return id
}

export function createSite(db: AppDb, ctx: AuthCtx, raw: CreateSiteInput): { id: string } {
	const input = parseInput(createSiteInput, raw)
	if (!canCreateSite(ctx)) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return db.transaction((tx) => ({ id: insertSite(tx, ctx, input) }))
}

/**
 * Creates all entries with their sources and parts, or none. A source whose
 * address is already in the bibliography cites that entry.
 */
export function importSites(
	db: AppDb,
	ctx: AuthCtx,
	raw: ImportSitesInput,
): { count: number; updated: number } {
	const input = parseInput(importSitesInput, raw)
	const updates = input.updates ?? []
	if (!input.sites.length && !updates.length)
		throw new ItemsError(422, 'INVALID_INPUT', 'nothing to import')
	if (!canCreateSite(ctx)) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return db.transaction((tx) => {
		for (const { siteId, source } of updates) citeUrl(tx, ctx, siteId, source)
		for (const { sources, parts, ...site } of input.sites) {
			const siteId = insertSite(tx, ctx, {
				...site,
				visibility: input.visibility,
				unconfirmed: input.unconfirmed,
			})
			// One by one: their ids keep the order given.
			for (const part of parts ?? []) {
				tx.insert(siteParts)
					.values({ ...part, siteId, createdBy: ctx.userId })
					.run()
			}
			if (!sources?.length) continue
			tx.insert(siteSources)
				.values(
					sources.map((s, i) => ({
						siteId,
						number: i + 1,
						entryId: entryForUrl(tx, ctx, { text: s.text, url: s.url ?? null }),
					})),
				)
				.run()
		}
		return { count: input.sites.length, updated: new Set(updates.map((u) => u.siteId)).size }
	})
}

/** The site at the version the caller read. */
function requireSiteVersion(
	db: DbOrTx,
	ctx: AuthCtx,
	input: { id: string; version: number },
	min: 'edit' | 'manage',
): Site {
	const { site } = requireSiteForCtx(db, ctx, input.id, min)
	if (site.version !== input.version) throw conflict()
	return site
}

/** Writes `set` as the next version, guarded by the old one; keeps the article's history. */
function writeSite(db: DbOrTx, ctx: AuthCtx, site: Site, set: Partial<Site>): number {
	const version = site.version + 1
	const written = db
		.update(sites)
		.set({ ...set, version, updatedAt: new Date() })
		.where(and(eq(sites.id, site.id), eq(sites.version, site.version)))
		.returning({ id: sites.id })
		.get()
	if (!written) throw conflict()
	if (set.article !== undefined && set.article !== site.article) {
		addRevision(db, ctx, site.id, version, set.article)
	}
	return version
}

export function updateSite(db: AppDb, ctx: AuthCtx, raw: UpdateSiteInput): { version: number } {
	const input = parseInput(updateSiteInput, raw)
	return db.transaction((tx) => {
		const min = input.visibility === undefined ? 'edit' : 'manage'
		const site = requireSiteVersion(tx, ctx, input, min)
		const { id: _id, version: _version, ...set } = input
		return { version: writeSite(tx, ctx, site, set) }
	})
}

/**
 * Changes a site and adds sources and parts, or nothing. Each source gets the site's next
 * number (or that of the same address), and the texts sent along are made to cite it.
 */
export function extendSite(db: AppDb, ctx: AuthCtx, raw: ExtendSiteInput): { version: number } {
	const input = parseInput(extendSiteInput, raw)
	const { id, version: _version, sources = [], parts = [], ...set } = input
	if (new Set(sources.map((s) => s.number)).size < sources.length)
		throw new ItemsError(422, 'INVALID_INPUT', 'source numbers must be unique')
	return db.transaction((tx) => {
		const site = requireSiteVersion(tx, ctx, input, 'edit')
		const numbers = new Map<number, number>()
		for (const { number, text, url = null } of sources)
			numbers.set(number, citeUrl(tx, ctx, id, { text, url }))
		for (const part of parts) insertPart(tx, ctx, id, part)
		if (set.article !== undefined) set.article = renumberCitations(set.article, numbers)
		if (set.timeline)
			set.timeline = set.timeline.map((e) => ({
				...e,
				text: renumberCitations(e.text, numbers),
			}))
		return { version: writeSite(tx, ctx, site, set) }
	})
}

export function deleteSite(db: AppDb, ctx: AuthCtx, raw: { id: string; version: number }): void {
	const input = parseInput(siteRefInput, raw)
	db.transaction((tx) => {
		const site = requireSiteVersion(tx, ctx, input, 'manage')
		const hashes = tx
			.select({ sha256: sitePhotos.sha256 })
			.from(sitePhotos)
			.where(eq(sitePhotos.siteId, site.id))
			.all()
		const deleted = tx
			.delete(sites)
			.where(and(eq(sites.id, site.id), eq(sites.version, site.version)))
			.returning({ id: sites.id })
			.get()
		if (!deleted) throw conflict()
		enqueueBlobGc(
			tx,
			hashes.map((h) => h.sha256),
		)
	})
	kickJobWorker()
}

// --- Revisions ---------------------------------------------------------------

export function listRevisions(db: AppDb, ctx: AuthCtx, raw: { siteId: string }): SiteRevisionRow[] {
	const { siteId } = parseInput(siteIdInput, raw)
	requireSiteForCtx(db, ctx, siteId, 'edit')
	return db
		.select({
			id: siteRevisions.id,
			version: siteRevisions.version,
			article: siteRevisions.article,
			createdAt: siteRevisions.createdAt,
			author: users.displayName,
		})
		.from(siteRevisions)
		.leftJoin(users, eq(users.id, siteRevisions.createdBy))
		.where(eq(siteRevisions.siteId, siteId))
		.orderBy(desc(siteRevisions.version))
		.all()
}

/** Writes an old text as the newest one. */
export function restoreRevision(
	db: AppDb,
	ctx: AuthCtx,
	raw: { id: string; version: number; revisionId: string },
): { version: number } {
	const input = parseInput(restoreRevisionInput, raw)
	return db.transaction((tx) => {
		const site = requireSiteVersion(tx, ctx, input, 'edit')
		const revision = tx
			.select({ article: siteRevisions.article })
			.from(siteRevisions)
			.where(and(eq(siteRevisions.id, input.revisionId), eq(siteRevisions.siteId, site.id)))
			.get()
		if (!revision) throw new ItemsError(404, 'SITE_REVISION_NOT_FOUND')
		return { version: writeSite(tx, ctx, site, { article: revision.article }) }
	})
}

// --- Linked inventory items ----------------------------------------------------

type ItemLink = { siteId: string; itemId: string }

/** Edit on the site, and the item visible (an invisible one answers ITEM_NOT_FOUND). */
function requireLink(db: DbOrTx, ctx: AuthCtx, raw: ItemLink): ItemLink {
	const input = parseInput(siteItemInput, raw)
	requireSiteForCtx(db, ctx, input.siteId, 'edit')
	requireItemForCtx(db, ctx, input.itemId)
	return input
}

export function linkItem(db: AppDb, ctx: AuthCtx, raw: ItemLink): void {
	db.transaction((tx) => {
		const { siteId, itemId } = requireLink(tx, ctx, raw)
		tx.insert(siteItems)
			.values({ siteId, itemId, createdBy: ctx.userId })
			.onConflictDoNothing()
			.run()
	})
}

export function unlinkItem(db: AppDb, ctx: AuthCtx, raw: ItemLink): void {
	db.transaction((tx) => {
		const { siteId, itemId } = requireLink(tx, ctx, raw)
		tx.delete(siteItems)
			.where(and(eq(siteItems.siteId, siteId), eq(siteItems.itemId, itemId)))
			.run()
	})
}

/** The visible sites linked to a visible item. */
export function sitesForItem(db: AppDb, ctx: AuthCtx, itemId: string) {
	requireItemForCtx(db, ctx, itemId)
	return db
		.select({ id: sites.id, name: sites.name, category: sites.category })
		.from(siteItems)
		.innerJoin(sites, eq(sites.id, siteItems.siteId))
		.where(and(eq(siteItems.itemId, itemId), visibleSitesWhere(ctx)))
		.orderBy(asc(sites.name), asc(sites.id))
		.all()
}
