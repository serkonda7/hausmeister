// Historic sites: list, detail, article with revisions, sharing, sources and
// linked inventory items. Photos: ./photos.ts.
// Who may do what: authz/sites.ts.
//
// Site writes pass the `version` they read (VERSION_CONFLICT on mismatch).
// Sources, parts, photos and links don't touch it.
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { normalizeSearchText } from 'shared/src/normalize'
import {
	type AddSourceInput,
	addSourceInput,
	byIdInput,
	type CreateSiteInput,
	createSiteInput,
	type ImportSitesInput,
	importSitesInput,
	restoreRevisionInput,
	searchSitesInput,
	type ShareSiteInput,
	shareSiteInput,
	siteIdInput,
	siteItemInput,
	siteRefInput,
	type UpdateSiteInput,
	updateSiteInput,
	type UpdateSourceInput,
	updateSourceInput,
} from 'shared/src/sites/inputs'
import type { SiteDetail, SiteListRow, SiteRevisionRow } from 'shared/src/sites/types'
import { enqueueBlobGc } from '../attachments/gc'
import type { AuthCtx } from '../authz/ctx'
import { requireItemForCtx } from '../authz/load'
import { visibleItemsWhere } from '../authz/predicates'
import { validateGrantPrincipal } from '../authz/principals'
import {
	canCreateSite,
	loadSiteForCtx,
	requireSiteForCtx,
	siteAtLeast,
	visibleSitesWhere,
} from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import {
	items,
	itemTypes,
	type Site,
	siteGrants,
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
import { sitePartList } from './parts'
import { photoOrder, photoRow, sitePhotoList } from './photos'

export function listSites(db: AppDb, ctx: AuthCtx): SiteListRow[] {
	const visibleIds = db.select({ id: sites.id }).from(sites).where(visibleSitesWhere(ctx))
	const rows = db.select().from(sites).where(visibleSitesWhere(ctx)).all()

	const covers = new Map<string, string>()
	for (const p of db
		.select({ id: sitePhotos.id, siteId: sitePhotos.siteId })
		.from(sitePhotos)
		.where(inArray(sitePhotos.siteId, visibleIds))
		.orderBy(asc(sitePhotos.siteId), ...photoOrder)
		.all()) {
		if (!covers.has(p.siteId)) covers.set(p.siteId, p.id)
	}

	return rows
		.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		.map((s) => ({
			id: s.id,
			name: s.name,
			aliases: s.aliases,
			category: s.category,
			lat: s.lat,
			lng: s.lng,
			condition: s.condition,
			access: s.access,
			summary: s.summary,
			coverPhotoId: covers.get(s.id) ?? null,
			updatedAt: s.updatedAt,
		}))
}

/** NFKC, so that "m2" finds "m²". */
const searchable = (s: string) => normalizeSearchText(s.normalize('NFKC'))

/**
 * Ids of the visible sites whose texts contain every word of `q`, ignoring case
 * and accents. SQL alone decides what is visible; the words are matched in JS,
 * since a family's map has few enough entries to read them all.
 */
export function searchSites(db: AppDb, ctx: AuthCtx, raw: { q: string }): string[] {
	const words = searchable(parseInput(searchSitesInput, raw).q).split(' ').filter(Boolean)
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
	for (const s of db
		.select({ siteId: siteSources.siteId, text: siteSources.text })
		.from(siteSources)
		.where(inArray(siteSources.siteId, visibleIds))
		.all()) {
		texts.get(s.siteId)?.push(s.text)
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
			const text = searchable(parts.filter(Boolean).join(' '))
			return words.every((w) => text.includes(w))
		})
		.map(([id]) => id)
}

export function getSite(db: AppDb, ctx: AuthCtx, raw: { siteId: string }): SiteDetail {
	const { siteId } = parseInput(siteIdInput, raw)
	const { site: s, level } = requireSiteForCtx(db, ctx, siteId)
	const photos = sitePhotoList(db, s.id)
	const sources = db
		.select()
		.from(siteSources)
		.where(eq(siteSources.siteId, s.id))
		.orderBy(asc(siteSources.number))
		.all()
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
	const sharedWith = siteAtLeast(level, 'manage')
		? db
				.select({ id: users.id, displayName: users.displayName })
				.from(siteGrants)
				.innerJoin(users, eq(users.id, siteGrants.principalId))
				.where(eq(siteGrants.siteId, s.id))
				.orderBy(asc(users.displayName), asc(users.id))
				.all()
		: null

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
		built: s.built,
		usedUntil: s.usedUntil,
		facts: s.facts,
		timeline: s.timeline,
		summary: s.summary,
		article: s.article,
		visibility: s.visibility,
		createdAt: s.createdAt,
		updatedAt: s.updatedAt,
		photos: photos.map(photoRow),
		parts: sitePartList(db, s.id),
		sources: sources.map((q) => ({ id: q.id, number: q.number, text: q.text, url: q.url })),
		items: linked,
		sharedWith,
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
			built: input.built ?? null,
			usedUntil: input.usedUntil ?? null,
			facts: input.facts ?? [],
			timeline: input.timeline ?? [],
			summary: input.summary ?? null,
			article: input.article ?? '',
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

/** Creates all entries with their sources and parts, or none. */
export function importSites(db: AppDb, ctx: AuthCtx, raw: ImportSitesInput): { count: number } {
	const input = parseInput(importSitesInput, raw)
	if (!canCreateSite(ctx)) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return db.transaction((tx) => {
		for (const { sources, parts, ...site } of input.sites) {
			const siteId = insertSite(tx, ctx, { ...site, visibility: input.visibility })
			// One by one: their ids keep the order given.
			for (const { name, note, lat, lng } of parts ?? []) {
				tx.insert(siteParts)
					.values({ siteId, name, note: note ?? null, lat, lng, createdBy: ctx.userId })
					.run()
			}
			if (!sources?.length) continue
			tx.insert(siteSources)
				.values(
					sources.map((s, i) => ({
						siteId,
						number: i + 1,
						text: s.text,
						url: s.url ?? null,
					})),
				)
				.run()
		}
		return { count: input.sites.length }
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
		const site = requireSiteVersion(tx, ctx, input, 'edit')
		const set: Partial<Site> = {}
		if (input.name !== undefined) set.name = input.name
		if (input.aliases !== undefined) set.aliases = input.aliases
		if (input.category !== undefined) set.category = input.category
		if (input.lat !== undefined) set.lat = input.lat
		if (input.lng !== undefined) set.lng = input.lng
		if (input.condition !== undefined) set.condition = input.condition
		if (input.access !== undefined) set.access = input.access
		if (input.accessNote !== undefined) set.accessNote = input.accessNote
		if (input.heritage !== undefined) set.heritage = input.heritage
		if (input.built !== undefined) set.built = input.built
		if (input.usedUntil !== undefined) set.usedUntil = input.usedUntil
		if (input.facts !== undefined) set.facts = input.facts
		if (input.timeline !== undefined) set.timeline = input.timeline
		if (input.summary !== undefined) set.summary = input.summary
		if (input.article !== undefined) set.article = input.article
		return { version: writeSite(tx, ctx, site, set) }
	})
}

/** Sets the visibility and replaces the list of readers. Needs `manage`. */
export function shareSite(db: AppDb, ctx: AuthCtx, raw: ShareSiteInput): { version: number } {
	const input = parseInput(shareSiteInput, raw)
	return db.transaction((tx) => {
		const site = requireSiteVersion(tx, ctx, input, 'manage')
		const before = new Set(
			tx
				.select({ id: siteGrants.principalId })
				.from(siteGrants)
				.where(eq(siteGrants.siteId, site.id))
				.all()
				.map((g) => g.id),
		)
		const principalIds = [...new Set(input.principalIds)]
		for (const principalId of principalIds) {
			// A grant that exists may be sent back as it is, even if its person was disabled since.
			if (before.has(principalId)) continue
			const r = validateGrantPrincipal(tx, { principalId })
			if (!r.ok) throw new ItemsError(422, 'GRANT_INVALID', r.error)
		}
		tx.delete(siteGrants).where(eq(siteGrants.siteId, site.id)).run()
		for (const principalId of principalIds) {
			tx.insert(siteGrants).values({ siteId: site.id, principalId }).run()
		}
		return { version: writeSite(tx, ctx, site, { visibility: input.visibility }) }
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

// --- Sources -----------------------------------------------------------------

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
		for (const m of text.matchAll(/\[\^(\d{1,6})\]/g)) max = Math.max(max, Number(m[1]))
	}
	return max + 1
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
				text: input.text,
				url: input.url ?? null,
			})
			.returning({ id: siteSources.id, number: siteSources.number })
			.get()
	})
}

/** 404 when unknown or its site is invisible, 403 below `edit`. */
function requireSourceForEdit(db: DbOrTx, ctx: AuthCtx, sourceId: string) {
	const source = db.select().from(siteSources).where(eq(siteSources.id, sourceId)).get()
	const found = source && loadSiteForCtx(db, ctx, source.siteId)
	if (!source || !found) throw new ItemsError(404, 'SITE_SOURCE_NOT_FOUND')
	if (!siteAtLeast(found.level, 'edit')) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return source
}

export function updateSource(db: AppDb, ctx: AuthCtx, raw: UpdateSourceInput): void {
	const input = parseInput(updateSourceInput, raw)
	db.transaction((tx) => {
		const source = requireSourceForEdit(tx, ctx, input.id)
		tx.update(siteSources)
			.set({ text: input.text, url: input.url === undefined ? source.url : input.url })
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
