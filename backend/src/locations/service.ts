// Locations: a tree of places with short codes.
//
// Rights:
//  - read: admins and members see the whole tree; guests only the locations
//    on the path of an item they can see (./visibility.ts). Item counts only
//    count items visible to the caller.
//  - create, rename, move, change kind/notes: admins and members (locations are shared household structure, so any member may tidy them up).
//    Guests never.
//  - photos: seen with the location, changed by those who may edit it (./photos.ts).
//  - delete: a member only an empty location (no sub-locations, no items at
//    all, including ones they cannot see; the error says only "not empty").
//    An admin any location: its sub-locations and items move up to the parent
//    (or to "no location" at the top), each moved item gets an item.moved event.
import { and, count, eq, getTableColumns, inArray, isNull, sql } from 'drizzle-orm'
import { buildTree, subtreeTotals } from 'shared/src/item-types/tree'
import { DEFAULT_LOCATION_KIND, type LocationKind } from 'shared/src/items/constants'
import {
	type CreateLocationInput,
	createLocationInput,
	idSchema,
	moveLocationInput,
	type UpdateLocationInput,
	updateLocationInput,
} from 'shared/src/items/inputs'
import type { LocationDetail, LocationNode, LocationSummary } from 'shared/src/items/types'
import { enqueueBlobGc } from '../attachments/gc'
import { can, visibleItemsWhere } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { items, locations } from '../db/schema'
import { recordEvent } from '../history/record'
import { writeVersioned } from '../items/access'
import { uniqueLocationCode } from '../items/codes'
import { ItemsError, parseInput } from '../items/errors'
import { kickJobWorker } from '../jobs/worker'
import { locationPhotoList } from './photos'
import { canSeeLocation, locationChain, locationSubtreeIds, visibleLocationIds } from './visibility'

const notFound = () => new ItemsError(404, 'LOCATION_NOT_FOUND')

function assertCanWrite(ctx: AuthCtx) {
	if (!can(ctx, 'items.write')) throw new ItemsError(403, 'LOCATION_FORBIDDEN')
}

function summaries(db: DbOrTx, ctx: AuthCtx): LocationSummary[] {
	const visible = visibleLocationIds(db, ctx)
	const rows = db
		.select({
			...getTableColumns(locations),
			// Qualified by hand: drizzle drops table names in single-table selects.
			coverPhotoId: sql<string | null>`(select p.id from location_photos p
				where p.location_id = locations.id
				order by p.sort, p.created_at, p.id limit 1)`,
		})
		.from(locations)
		.all()
		.filter((l) => canSeeLocation(visible, l.id))
	const counts = new Map(
		db
			.select({ id: items.locationId, n: count() })
			.from(items)
			.where(and(visibleItemsWhere(ctx), sql`${items.locationId} is not null`))
			.groupBy(items.locationId)
			.all()
			.map((r) => [r.id!, r.n]),
	)
	const totals = subtreeTotals(rows, counts)
	return rows.map((l) => ({
		id: l.id,
		parentId: l.parentId,
		name: l.name,
		kind: (l.kind as LocationKind | null) ?? DEFAULT_LOCATION_KIND,
		shortCode: l.shortCode,
		notes: l.notes,
		itemCount: counts.get(l.id) ?? 0,
		totalCount: totals.get(l.id)!,
		coverPhotoId: l.coverPhotoId,
	}))
}

/** The location tree the caller may see, siblings sorted by name. */
export function listLocations(db: AppDb, ctx: AuthCtx): LocationNode[] {
	const list = summaries(db, ctx)
	// A guest's subtree may start below the root: its parent is then invisible.
	const ids = new Set(list.map((l) => l.id))
	return buildTree(
		list.map((l) => (l.parentId && !ids.has(l.parentId) ? { ...l, parentId: null } : l)),
	)
}

export function getLocation(db: AppDb, ctx: AuthCtx, id: string): LocationDetail {
	const list = summaries(db, ctx)
	const loc = list.find((l) => l.id === id)
	if (!loc) throw notFound()
	const path = locationChain(db, id).slice(0, -1)
	const empty =
		loc.itemCount === 0 && !list.some((l) => l.parentId === id) && isTrulyEmpty(db, id)
	return {
		...loc,
		photos: locationPhotoList(db, id).map((p) => ({ id: p.id, originalName: p.originalName })),
		path,
		children: list
			.filter((l) => l.parentId === id)
			.sort((a, b) => a.name.localeCompare(b.name, 'de')),
		canEdit: can(ctx, 'items.write'),
		canDelete: ctx.admin || (can(ctx, 'items.write') && empty),
	}
}

/**
 * No sub-locations and no items at all (visibility ignored).
 *
 * Accepted trade-off: `canDelete` and LOCATION_NOT_EMPTY tell a member that a
 * location which looks empty holds something they cannot see (only that, never
 * what). Moving hidden contents up silently would change other people's items
 * behind their backs.
 */
function isTrulyEmpty(db: DbOrTx, id: string): boolean {
	const child = db
		.select({ id: locations.id })
		.from(locations)
		.where(eq(locations.parentId, id))
		.get()
	if (child) return false
	return !db.select({ id: items.id }).from(items).where(eq(items.locationId, id)).get()
}

function assertParent(db: DbOrTx, parentId: string | null) {
	if (!parentId) return
	const p = db
		.select({ id: locations.id })
		.from(locations)
		.where(eq(locations.id, parentId))
		.get()
	if (!p) throw notFound()
}

function assertNameFree(db: DbOrTx, parentId: string | null, name: string, selfId?: string) {
	const siblings = db
		.select({ id: locations.id, name: locations.name })
		.from(locations)
		.where(parentId ? eq(locations.parentId, parentId) : isNull(locations.parentId))
		.all()
	const key = name.toLocaleLowerCase('de')
	if (siblings.some((s) => s.id !== selfId && s.name.toLocaleLowerCase('de') === key))
		throw new ItemsError(409, 'LOCATION_NAME_TAKEN')
}

export function createLocation(
	db: AppDb,
	ctx: AuthCtx,
	raw: CreateLocationInput,
): { id: string; shortCode: string } {
	assertCanWrite(ctx)
	const input = parseInput(createLocationInput, raw)
	const kind = input.kind ?? DEFAULT_LOCATION_KIND
	return db.transaction((tx) => {
		const parentId = input.parentId ?? null
		assertParent(tx, parentId)
		assertNameFree(tx, parentId, input.name)
		const shortCode = uniqueLocationCode(tx, parentId, input.name)
		const row = tx
			.insert(locations)
			.values({
				name: input.name,
				parentId,
				kind,
				notes: input.notes ?? null,
				shortCode,
			})
			.returning({ id: locations.id })
			.get()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.created',
			diff: { locationId: row.id, name: input.name, parentId, kind },
		})
		return { id: row.id, shortCode }
	})
}

function requireLocation(db: DbOrTx, id: string) {
	const l = db.select().from(locations).where(eq(locations.id, id)).get()
	if (!l) throw notFound()
	return l
}

/** Rename, change kind or notes. */
export function updateLocation(db: AppDb, ctx: AuthCtx, raw: UpdateLocationInput) {
	assertCanWrite(ctx)
	const input = parseInput(updateLocationInput, raw)
	db.transaction((tx) => {
		const l = requireLocation(tx, input.id)
		const next = {
			name: input.name ?? l.name,
			kind: input.kind ?? l.kind ?? DEFAULT_LOCATION_KIND,
			notes: input.notes === undefined ? l.notes : input.notes,
		}
		if (next.name !== l.name) assertNameFree(tx, l.parentId, next.name, l.id)
		const changes: Record<string, { from: unknown; to: unknown }> = {}
		for (const k of ['name', 'kind', 'notes'] as const)
			if (next[k] !== l[k]) changes[k] = { from: l[k], to: next[k] }
		if (Object.keys(changes).length === 0) return
		tx.update(locations).set(next).where(eq(locations.id, l.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.updated',
			diff: { locationId: l.id, ...changes },
		})
	})
}

/** Moves a location under another one (null = top level); no cycles. */
export function moveLocation(
	db: AppDb,
	ctx: AuthCtx,
	raw: { id: string; parentId: string | null },
) {
	assertCanWrite(ctx)
	const input = parseInput(moveLocationInput, raw)
	db.transaction((tx) => {
		const l = requireLocation(tx, input.id)
		if (l.parentId === input.parentId) return
		assertParent(tx, input.parentId)
		if (input.parentId && locationSubtreeIds(tx, l.id).includes(input.parentId))
			throw new ItemsError(409, 'LOCATION_CYCLE')
		assertNameFree(tx, input.parentId, l.name, l.id)
		tx.update(locations).set({ parentId: input.parentId }).where(eq(locations.id, l.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.moved',
			diff: { locationId: l.id, parentId: { from: l.parentId, to: input.parentId } },
		})
	})
}

export function deleteLocation(
	db: AppDb,
	ctx: AuthCtx,
	raw: { id: string },
): { movedItems: number; movedLocations: number } {
	assertCanWrite(ctx)
	const id = parseInput(idSchema, raw?.id)
	const result = db.transaction((tx) => {
		const l = requireLocation(tx, id)
		// Tells a member that hidden contents exist (accepted trade-off, see isTrulyEmpty).
		if (!ctx.admin && !isTrulyEmpty(tx, l.id)) throw new ItemsError(409, 'LOCATION_NOT_EMPTY')
		const childIds = tx
			.select({ id: locations.id })
			.from(locations)
			.where(eq(locations.parentId, l.id))
			.all()
			.map((r) => r.id)
		if (childIds.length)
			tx.update(locations)
				.set({ parentId: l.parentId })
				.where(inArray(locations.id, childIds))
				.run()
		const inside = tx
			.select({ id: items.id, version: items.version })
			.from(items)
			.where(eq(items.locationId, l.id))
			.all()
		for (const it of inside) {
			writeVersioned(tx, it.id, it.version, { locationId: l.parentId })
			recordEvent(tx, {
				actorId: ctx.userId,
				action: 'item.moved',
				itemId: it.id,
				diff: { locationId: { from: l.id, to: l.parentId }, reason: 'location_deleted' },
			})
		}
		// The photo rows cascade; their files go when nothing else uses them.
		enqueueBlobGc(
			tx,
			locationPhotoList(tx, l.id).map((p) => p.sha256),
		)
		tx.delete(locations).where(eq(locations.id, l.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'location.deleted',
			diff: { locationId: l.id, name: l.name, parentId: l.parentId, shortCode: l.shortCode },
		})
		return { movedItems: inside.length, movedLocations: childIds.length }
	})
	kickJobWorker()
	return result
}
