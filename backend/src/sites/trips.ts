// Trips: days out that string visits together. They need the map right: `read` to see,
// `write` to change (authz/sites.ts). Stops at sites the caller cannot see are left out in SQL,
// without a trace and never counted.
import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm'
import {
	byIdInput,
	type CreateTripInput,
	createTripInput,
	siteRefInput,
	type UpdateTripInput,
	updateTripInput,
} from 'shared/src/sites/inputs'
import type { TripDetail, TripListRow } from 'shared/src/sites/types'
import type { AuthCtx } from '../authz/ctx'
import { canDeleteTrip, canEditTrips, requireTrips, visibleSitesWhere } from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import { sitePhotos, sites, siteVisits, type Trip, trips } from '../db/schema'
import { conflict, ItemsError, parseInput } from '../items/errors'
import { photoOrder } from './photos'

const stopOrder = [
	asc(siteVisits.visitedOn),
	asc(siteVisits.visitedAt),
	asc(siteVisits.createdAt),
	asc(siteVisits.id),
]

/**
 * Per trip: the first photo taken on one of its stops, else the first photo of a
 * site it stops at.
 */
function tripCovers(db: DbOrTx, ctx: AuthCtx): Map<string, string> {
	const out = new Map<string, string>()
	for (const r of db
		.select({ tripId: siteVisits.tripId, photoId: sitePhotos.id })
		.from(siteVisits)
		.innerJoin(sites, eq(sites.id, siteVisits.siteId))
		.innerJoin(sitePhotos, eq(sitePhotos.siteId, sites.id))
		.where(and(isNotNull(siteVisits.tripId), visibleSitesWhere(ctx)))
		.orderBy(
			asc(siteVisits.tripId),
			sql`coalesce(${sitePhotos.visitId} = ${siteVisits.id}, 0) desc`,
			...stopOrder,
			...photoOrder,
		)
		.all()) {
		if (!out.has(r.tripId!)) out.set(r.tripId!, r.photoId)
	}
	return out
}

export function listTrips(db: AppDb, ctx: AuthCtx): TripListRow[] {
	requireTrips(ctx, 'read')
	const counts = new Map(
		db
			.select({ tripId: siteVisits.tripId, count: sql<number>`count(*)` })
			.from(siteVisits)
			.innerJoin(sites, eq(sites.id, siteVisits.siteId))
			.where(and(isNotNull(siteVisits.tripId), visibleSitesWhere(ctx)))
			.groupBy(siteVisits.tripId)
			.all()
			.map((r) => [r.tripId, r.count]),
	)
	const covers = tripCovers(db, ctx)
	return db
		.select()
		.from(trips)
		.orderBy(desc(trips.startedOn), desc(trips.createdAt), desc(trips.id))
		.all()
		.map((t) => ({
			id: t.id,
			title: t.title,
			startedOn: t.startedOn,
			endedOn: t.endedOn,
			distanceKm: t.distanceKm,
			companions: t.companions,
			stopCount: counts.get(t.id) ?? 0,
			coverPhotoId: covers.get(t.id) ?? null,
		}))
}

function requireTrip(db: DbOrTx, ctx: AuthCtx, id: string, need: 'read' | 'write'): Trip {
	requireTrips(ctx, need)
	const trip = db.select().from(trips).where(eq(trips.id, id)).get()
	if (!trip) throw new ItemsError(404, 'TRIP_NOT_FOUND')
	return trip
}

export function getTrip(db: AppDb, ctx: AuthCtx, raw: { id: string }): TripDetail {
	const trip = requireTrip(db, ctx, parseInput(byIdInput, raw).id, 'read')
	const where = and(eq(siteVisits.tripId, trip.id), visibleSitesWhere(ctx))
	const stops = db
		.select({
			visitId: siteVisits.id,
			visitedOn: siteVisits.visitedOn,
			visitedAt: siteVisits.visitedAt,
			notes: siteVisits.notes,
			site: {
				id: sites.id,
				name: sites.name,
				category: sites.category,
				lat: sites.lat,
				lng: sites.lng,
			},
		})
		.from(siteVisits)
		.innerJoin(sites, eq(sites.id, siteVisits.siteId))
		.where(where)
		.orderBy(...stopOrder)
		.all()
	const photos = db
		.select({ id: sitePhotos.id, visitId: sitePhotos.visitId })
		.from(sitePhotos)
		.innerJoin(siteVisits, eq(siteVisits.id, sitePhotos.visitId))
		.innerJoin(sites, eq(sites.id, siteVisits.siteId))
		.where(where)
		.orderBy(...photoOrder)
		.all()
	return {
		id: trip.id,
		version: trip.version,
		title: trip.title,
		startedOn: trip.startedOn,
		endedOn: trip.endedOn,
		distanceKm: trip.distanceKm,
		companions: trip.companions,
		notes: trip.notes,
		canEdit: canEditTrips(ctx),
		canDelete: canDeleteTrip(ctx, trip),
		stops: stops.map((s) => ({
			visitId: s.visitId,
			visitedOn: s.visitedOn,
			visitedAt: s.visitedAt,
			notes: s.notes,
			photoIds: photos.filter((p) => p.visitId === s.visitId).map((p) => p.id),
			site: s.site,
		})),
	}
}

/** The stored fields of a create or update; optional ones left out become null. */
function tripValues(input: typeof createTripInput.infer) {
	if (input.endedOn && input.endedOn < input.startedOn) {
		throw new ItemsError(422, 'INVALID_INPUT', 'endedOn: before startedOn')
	}
	return {
		title: input.title,
		startedOn: input.startedOn,
		endedOn: input.endedOn ?? null,
		distanceKm: input.distanceKm ?? null,
		companions: input.companions ?? null,
		notes: input.notes ?? null,
	}
}

export function createTrip(db: AppDb, ctx: AuthCtx, raw: CreateTripInput): { id: string } {
	const input = parseInput(createTripInput, raw)
	requireTrips(ctx, 'write')
	return db
		.insert(trips)
		.values({ ...tripValues(input), createdBy: ctx.userId })
		.returning({ id: trips.id })
		.get()
}

export function updateTrip(db: AppDb, ctx: AuthCtx, raw: UpdateTripInput): { version: number } {
	const input = parseInput(updateTripInput, raw)
	return db.transaction((tx) => {
		const trip = requireTrip(tx, ctx, input.id, 'write')
		if (trip.version !== input.version) throw conflict()
		const version = trip.version + 1
		const written = tx
			.update(trips)
			.set({ ...tripValues(input), version, updatedAt: new Date() })
			.where(and(eq(trips.id, trip.id), eq(trips.version, trip.version)))
			.returning({ id: trips.id })
			.get()
		if (!written) throw conflict()
		return { version }
	})
}

/** Creator or admin. The visits stay (trip_id becomes null). */
export function deleteTrip(db: AppDb, ctx: AuthCtx, raw: { id: string; version: number }): void {
	const input = parseInput(siteRefInput, raw)
	db.transaction((tx) => {
		const trip = requireTrip(tx, ctx, input.id, 'write')
		if (!canDeleteTrip(ctx, trip)) throw new ItemsError(403, 'TRIP_FORBIDDEN')
		if (trip.version !== input.version) throw conflict()
		const deleted = tx
			.delete(trips)
			.where(and(eq(trips.id, trip.id), eq(trips.version, trip.version)))
			.returning({ id: trips.id })
			.get()
		if (!deleted) throw conflict()
	})
}
