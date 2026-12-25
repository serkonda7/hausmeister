// Photos of a location. They share the blob store, image sanitizing, thumbnails
// and garbage collection with item attachments. The cover is the first photo.
// Rights follow the location: seen with it (otherwise 404), changed by those who
// may edit locations (./service.ts).
import { asc, eq, sql } from 'drizzle-orm'
import { cleanFileName } from 'shared/src/attachments/rules'
import type { MovePhotoInput } from 'shared/src/sites/inputs'
import { byIdInput, movePhotoInput } from 'shared/src/sites/inputs'
import { enqueueBlobGc, THUMB_JOB } from '../attachments/gc'
import { prepareUpload } from '../attachments/process'
import { writeSortOrder } from '../attachments/sort-order'
import type { BlobStore } from '../attachments/storage'
import { can } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { type LocationPhoto, locationPhotos, locations } from '../db/schema'
import { recordEvent } from '../history/record'
import { ItemsError, parseInput } from '../items/errors'
import { enqueueJob } from '../jobs/queue'
import { kickJobWorker } from '../jobs/worker'
import { canSeeLocation, visibleLocationIds } from './visibility'

export const MAX_LOCATION_PHOTOS = 30

/** Display order, the cover first (the same order as `coverPhotoId` in ./service.ts). */
export function locationPhotoList(db: DbOrTx, locationId: string): LocationPhoto[] {
	return db
		.select()
		.from(locationPhotos)
		.where(eq(locationPhotos.locationId, locationId))
		.orderBy(asc(locationPhotos.sort), asc(locationPhotos.createdAt), asc(locationPhotos.id))
		.all()
}

/** Unknown and invisible locations answer the same 404, then 403 without the right to edit. */
export function requireLocationForPhotos(db: DbOrTx, ctx: AuthCtx, locationId: string) {
	const found = db
		.select({ id: locations.id })
		.from(locations)
		.where(eq(locations.id, locationId))
		.get()
	if (!found || !canSeeLocation(visibleLocationIds(db, ctx), locationId))
		throw new ItemsError(404, 'LOCATION_NOT_FOUND')
	if (!can(ctx, 'items.write')) throw new ItemsError(403, 'LOCATION_FORBIDDEN')
}

function requirePhotoForEdit(db: DbOrTx, ctx: AuthCtx, photoId: string): LocationPhoto {
	const photo = db.select().from(locationPhotos).where(eq(locationPhotos.id, photoId)).get()
	if (!photo || !canSeeLocation(visibleLocationIds(db, ctx), photo.locationId))
		throw new ItemsError(404, 'LOCATION_PHOTO_NOT_FOUND')
	if (!can(ctx, 'items.write')) throw new ItemsError(403, 'LOCATION_FORBIDDEN')
	return photo
}

function assertRoom(db: DbOrTx, locationId: string) {
	if (locationPhotoList(db, locationId).length >= MAX_LOCATION_PHOTOS)
		throw new ItemsError(409, 'LOCATION_PHOTO_LIMIT', String(MAX_LOCATION_PHOTOS))
}

/** Validates, sanitizes and stores one photo, appends it and queues the thumbnail. */
export async function uploadLocationPhoto(
	db: AppDb,
	ctx: AuthCtx,
	store: BlobStore,
	input: { locationId: string; fileName?: string | null; bytes: Uint8Array },
): Promise<{ id: string }> {
	const { locationId } = input
	requireLocationForPhotos(db, ctx, locationId)
	assertRoom(db, locationId)
	const prepared = await prepareUpload('photo', input.bytes)
	const sha256 = await store.put(prepared.data)

	// Synchronous from here: check again (it may have changed while sharp ran),
	// and make blob and row consistent in one tick (attachments/gc.ts).
	requireLocationForPhotos(db, ctx, locationId)
	store.ensureBlobSync(sha256, prepared.data)
	const row = db.transaction((tx) => {
		assertRoom(tx, locationId)
		const { next } = tx
			.select({ next: sql<number>`coalesce(max(${locationPhotos.sort}), -1) + 1` })
			.from(locationPhotos)
			.where(eq(locationPhotos.locationId, locationId))
			.get()!
		const inserted = tx
			.insert(locationPhotos)
			.values({
				locationId,
				sha256,
				mime: prepared.mime,
				bytes: prepared.data.byteLength,
				originalName: cleanFileName(input.fileName),
				sort: next,
				createdBy: ctx.userId,
			})
			.returning({ id: locationPhotos.id })
			.get()
		if (!store.hasThumb(sha256)) enqueueJob(tx, THUMB_JOB, { sha256 })
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.photo_added',
			diff: { locationId, photoId: inserted.id },
		})
		return inserted
	})
	kickJobWorker()
	return row
}

export function deleteLocationPhoto(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		tx.delete(locationPhotos).where(eq(locationPhotos.id, photo.id)).run()
		enqueueBlobGc(tx, [photo.sha256])
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.photo_removed',
			diff: { locationId: photo.locationId, photoId: photo.id },
		})
	})
	kickJobWorker()
}

export function setLocationCoverPhoto(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		const rest = locationPhotoList(tx, photo.locationId).filter((p) => p.id !== photo.id)
		writeSortOrder(tx, locationPhotos, [photo, ...rest])
	})
}

/** One place forward or back; nothing happens at the ends. */
export function moveLocationPhoto(db: AppDb, ctx: AuthCtx, raw: MovePhotoInput): void {
	const input = parseInput(movePhotoInput, raw)
	db.transaction((tx) => {
		const photo = requirePhotoForEdit(tx, ctx, input.id)
		const list = locationPhotoList(tx, photo.locationId)
		const at = list.findIndex((p) => p.id === photo.id)
		const to = input.direction === 'back' ? at - 1 : at + 1
		if (to < 0 || to >= list.length) return
		;[list[at], list[to]] = [list[to]!, list[at]!]
		writeSortOrder(tx, locationPhotos, list)
	})
}
