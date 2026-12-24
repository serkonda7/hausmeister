// Visits of a site (needs `edit` to write; without the map right nobody sees them, authz/sites.ts).
import { desc, eq } from 'drizzle-orm'
import {
	byIdInput,
	type CreateVisitInput,
	createVisitInput,
	type UpdateVisitInput,
	updateVisitInput,
} from 'shared/src/sites/inputs'
import type { SiteVisitRow } from 'shared/src/sites/types'
import type { AuthCtx } from '../authz/ctx'
import { loadSiteForCtx, requireSiteForCtx, requireTrips, siteAtLeast } from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import { type SitePhoto, siteVisits, trips } from '../db/schema'
import { ItemsError, parseInput } from '../items/errors'

/** Newest first. `photos` are the site's, in display order. Only for callers who may see visits. */
export function siteVisitRows(
	db: DbOrTx,
	siteId: string,
	photos: readonly SitePhoto[],
): SiteVisitRow[] {
	const rows = db
		.select({
			id: siteVisits.id,
			visitedOn: siteVisits.visitedOn,
			visitedAt: siteVisits.visitedAt,
			companions: siteVisits.companions,
			notes: siteVisits.notes,
			tripId: trips.id,
			tripTitle: trips.title,
		})
		.from(siteVisits)
		.leftJoin(trips, eq(trips.id, siteVisits.tripId))
		.where(eq(siteVisits.siteId, siteId))
		.orderBy(
			desc(siteVisits.visitedOn),
			desc(siteVisits.visitedAt),
			desc(siteVisits.createdAt),
			desc(siteVisits.id),
		)
		.all()
	return rows.map((v) => ({
		id: v.id,
		visitedOn: v.visitedOn,
		visitedAt: v.visitedAt,
		companions: v.companions,
		notes: v.notes,
		trip: v.tripId === null ? null : { id: v.tripId, title: v.tripTitle! },
		photoIds: photos.filter((p) => p.visitId === v.id).map((p) => p.id),
	}))
}

/** A trip named by a visit: the caller must be allowed to use trips, and it must exist. */
function checkTrip(db: DbOrTx, ctx: AuthCtx, tripId: string | null | undefined) {
	if (!tripId) return
	requireTrips(ctx, 'write')
	const trip = db.select({ id: trips.id }).from(trips).where(eq(trips.id, tripId)).get()
	if (!trip) throw new ItemsError(404, 'TRIP_NOT_FOUND')
}

export function createVisit(db: AppDb, ctx: AuthCtx, raw: CreateVisitInput): { id: string } {
	const input = parseInput(createVisitInput, raw)
	return db.transaction((tx) => {
		requireSiteForCtx(tx, ctx, input.siteId, 'edit')
		checkTrip(tx, ctx, input.tripId)
		return tx
			.insert(siteVisits)
			.values({
				siteId: input.siteId,
				tripId: input.tripId ?? null,
				visitedOn: input.visitedOn,
				visitedAt: input.visitedAt ?? null,
				companions: input.companions ?? null,
				notes: input.notes ?? null,
				createdBy: ctx.userId,
			})
			.returning({ id: siteVisits.id })
			.get()
	})
}

/** 404 when unknown or its site is invisible, 403 below `edit`. */
function requireVisitForEdit(db: DbOrTx, ctx: AuthCtx, visitId: string) {
	const visit = db.select().from(siteVisits).where(eq(siteVisits.id, visitId)).get()
	const found = visit && loadSiteForCtx(db, ctx, visit.siteId)
	if (!visit || !found) throw new ItemsError(404, 'VISIT_NOT_FOUND')
	if (!siteAtLeast(found.level, 'edit')) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return visit
}

export function updateVisit(db: AppDb, ctx: AuthCtx, raw: UpdateVisitInput): void {
	const input = parseInput(updateVisitInput, raw)
	db.transaction((tx) => {
		const visit = requireVisitForEdit(tx, ctx, input.id)
		checkTrip(tx, ctx, input.tripId)
		tx.update(siteVisits)
			.set({
				tripId: input.tripId ?? null,
				visitedOn: input.visitedOn,
				visitedAt: input.visitedAt ?? null,
				companions: input.companions ?? null,
				notes: input.notes ?? null,
				updatedAt: new Date(),
			})
			.where(eq(siteVisits.id, visit.id))
			.run()
	})
}

/** Its photos stay with the site (visit_id becomes null). */
export function deleteVisit(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const visit = requireVisitForEdit(tx, ctx, input.id)
		tx.delete(siteVisits).where(eq(siteVisits.id, visit.id)).run()
	})
}
