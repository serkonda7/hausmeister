// Photos of a site. They share the blob store, image sanitizing, thumbnails and
// garbage collection with item attachments. The cover is the first photo (`sort`).
import { and, asc, eq, sql } from 'drizzle-orm'
import { cleanFileName } from 'shared/src/attachments/rules'
import {
	byIdInput,
	type MovePhotoInput,
	movePhotoInput,
	photoGroup,
	type UpdatePhotoInput,
	updatePhotoInput,
} from 'shared/src/sites/inputs'
import type { SitePhotoRow } from 'shared/src/sites/types'
import { enqueueBlobGc, THUMB_JOB } from '../attachments/gc'
import { prepareUpload } from '../attachments/process'
import type { BlobStore } from '../attachments/storage'
import type { AuthCtx } from '../authz/ctx'
import { loadSiteForCtx, requireSiteForCtx, siteAtLeast } from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import { type SitePhoto, sitePhotos } from '../db/schema'
import { ItemsError, parseInput } from '../items/errors'
import { enqueueJob } from '../jobs/queue'
import { kickJobWorker } from '../jobs/worker'

export const photoRow = (p: SitePhoto): SitePhotoRow => ({
	id: p.id,
	caption: p.caption,
	credit: p.credit,
	dated: p.dated,
	compare: p.compare,
	group: p.group,
})

/** Display order, the cover first. */
export const photoOrder = [asc(sitePhotos.sort), asc(sitePhotos.createdAt), asc(sitePhotos.id)]

export function sitePhotoList(db: DbOrTx, siteId: string): SitePhoto[] {
	return db
		.select()
		.from(sitePhotos)
		.where(eq(sitePhotos.siteId, siteId))
		.orderBy(...photoOrder)
		.all()
}

/** A photo to change: 404 when unknown or its site is invisible, 403 below `edit`. */
function requirePhotoForEdit(db: DbOrTx, ctx: AuthCtx, photoId: string): SitePhoto {
	const photo = db.select().from(sitePhotos).where(eq(sitePhotos.id, photoId)).get()
	const found = photo && loadSiteForCtx(db, ctx, photo.siteId)
	if (!photo || !found) throw new ItemsError(404, 'SITE_PHOTO_NOT_FOUND')
	if (!siteAtLeast(found.level, 'edit')) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return photo
}

export type PhotoUpload = {
	siteId: string
	fileName?: string | null
	/** As sent; validated here. */
	group?: unknown
	bytes: Uint8Array
}

/** Validates, sanitizes and stores one photo, appends it to the site and queues the thumbnail. */
export async function uploadSitePhoto(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	input: PhotoUpload,
): Promise<SitePhotoRow> {
	requireSiteForCtx(db, ctx, input.siteId, 'edit')
	const group = parseInput(photoGroup, input.group ?? '')
	const prepared = await prepareUpload('photo', input.bytes)
	const sha256 = await store.put(prepared.data)

	// Synchronous from here: check again (it may have changed while sharp ran),
	// and make blob and row consistent in one tick (attachments/gc.ts).
	requireSiteForCtx(db, ctx, input.siteId, 'edit')
	store.ensureBlobSync(sha256, prepared.data)
	const row = db.transaction((tx) => {
		const { next } = tx
			.select({ next: sql<number>`coalesce(max(${sitePhotos.sort}), -1) + 1` })
			.from(sitePhotos)
			.where(eq(sitePhotos.siteId, input.siteId))
			.get()!
		const inserted = tx
			.insert(sitePhotos)
			.values({
				siteId: input.siteId,
				sha256,
				mime: prepared.mime,
				bytes: prepared.data.byteLength,
				originalName: cleanFileName(input.fileName),
				group,
				sort: next,
				createdBy: ctx.userId,
			})
			.returning()
			.get()
		if (!store.hasThumb(sha256)) enqueueJob(tx, THUMB_JOB, { sha256 })
		return inserted
	})
	kickJobWorker()
	return photoRow(row)
}

export function updatePhoto(db: AppDb, ctx: AuthCtx, raw: UpdatePhotoInput): SitePhotoRow {
	const input = parseInput(updatePhotoInput, raw)
	return db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		// The role is unique per site: take it from its holder first.
		if (input.compare) {
			tx.update(sitePhotos)
				.set({ compare: null })
				.where(
					and(eq(sitePhotos.siteId, photo.siteId), eq(sitePhotos.compare, input.compare)),
				)
				.run()
		}
		const set: Partial<SitePhoto> = {}
		if (input.caption !== undefined) set.caption = input.caption
		if (input.credit !== undefined) set.credit = input.credit
		if (input.dated !== undefined) set.dated = input.dated
		if (input.compare !== undefined) set.compare = input.compare
		if (input.group !== undefined) set.group = input.group
		if (Object.keys(set).length > 0) {
			tx.update(sitePhotos).set(set).where(eq(sitePhotos.id, photo.id)).run()
		}
		return photoRow({ ...photo, ...set })
	})
}

export function deletePhoto(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		tx.delete(sitePhotos).where(eq(sitePhotos.id, photo.id)).run()
		enqueueBlobGc(tx, [photo.sha256])
	})
	kickJobWorker()
}

export function setCoverPhoto(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		const rest = sitePhotoList(tx, photo.siteId).filter((p) => p.id !== photo.id)
		writeOrder(tx, [photo, ...rest])
	})
}

/** Within its group only, so the order of the groups stays. Nothing happens at the ends. */
export function movePhoto(db: AppDb, ctx: AuthCtx, raw: MovePhotoInput): void {
	const input = parseInput(movePhotoInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		const list = sitePhotoList(tx, photo.siteId)
		const peers = list.filter((p) => p.group === photo.group)
		const at = peers.findIndex((p) => p.id === photo.id)
		const other = peers[input.direction === 'back' ? at - 1 : at + 1]
		if (!other) return
		const a = list.findIndex((p) => p.id === photo.id)
		const b = list.findIndex((p) => p.id === other.id)
		;[list[a], list[b]] = [list[b]!, list[a]!]
		writeOrder(tx, list)
	})
}

/** Numbers `sort` consecutively in the order given. */
function writeOrder(db: DbOrTx, photos: SitePhoto[]): void {
	for (const [sort, p] of photos.entries()) {
		if (p.sort === sort) continue
		db.update(sitePhotos).set({ sort }).where(eq(sitePhotos.id, p.id)).run()
	}
}
