// The family's pins on the map ("Zuhause", "Oma & Opa"): a name, an icon, a
// position and optionally one of our locations. Unrelated to sites.
// Who may do what: authz/map-pins.ts.
import { and, eq } from 'drizzle-orm'
import {
	type CreateMapPinInput,
	createMapPinInput,
	type MapPinRefInput,
	mapPinRefInput,
	type UpdateMapPinInput,
	updateMapPinInput,
} from 'shared/src/map-pins/inputs'
import type { MapPinRow } from 'shared/src/map-pins/types'
import type { AuthCtx } from '../authz/ctx'
import { requireCreateMapPin, requireMapPinForEdit, visibleMapPinsWhere } from '../authz/map-pins'
import type { AppDb, DbOrTx } from '../db/client'
import { locations, mapPins } from '../db/schema'
import { conflict, ItemsError, parseInput } from '../items/errors'
import { canSeeLocation, visibleLocationIds } from '../locations/visibility'

export function listMapPins(db: AppDb, ctx: AuthCtx): MapPinRow[] {
	const visible = visibleLocationIds(db, ctx)
	return db
		.select({
			id: mapPins.id,
			name: mapPins.name,
			icon: mapPins.icon,
			lat: mapPins.lat,
			lng: mapPins.lng,
			location: { id: locations.id, name: locations.name },
			version: mapPins.version,
			updatedAt: mapPins.updatedAt,
		})
		.from(mapPins)
		.leftJoin(locations, eq(locations.id, mapPins.locationId))
		.where(visibleMapPinsWhere(ctx))
		.all()
		.map((p) => ({
			...p,
			location: p.location && canSeeLocation(visible, p.location.id) ? p.location : null,
		}))
}

function checkLocation(db: DbOrTx, ctx: AuthCtx, id: string | null | undefined) {
	if (!id) return
	const found = db.select({ id: locations.id }).from(locations).where(eq(locations.id, id)).get()
	if (!found || !canSeeLocation(visibleLocationIds(db, ctx), id))
		throw new ItemsError(422, 'LOCATION_NOT_FOUND')
}

export function createMapPin(db: AppDb, ctx: AuthCtx, raw: CreateMapPinInput): { id: string } {
	const input = parseInput(createMapPinInput, raw)
	return db.transaction((tx) => {
		requireCreateMapPin(ctx)
		checkLocation(tx, ctx, input.locationId)
		return tx.insert(mapPins).values(input).returning({ id: mapPins.id }).get()
	})
}

/** The pin at the version the caller read. */
function pinForWrite(db: DbOrTx, ctx: AuthCtx, input: { id: string; version: number }) {
	const pin = requireMapPinForEdit(db, ctx, input.id)
	if (pin.version !== input.version) throw conflict()
	return pin
}

export function updateMapPin(db: AppDb, ctx: AuthCtx, raw: UpdateMapPinInput): void {
	const { id, version, ...set } = parseInput(updateMapPinInput, raw)
	db.transaction((tx) => {
		pinForWrite(tx, ctx, { id, version })
		checkLocation(tx, ctx, set.locationId)
		tx.update(mapPins)
			.set({ ...set, version: version + 1, updatedAt: new Date() })
			.where(and(eq(mapPins.id, id), eq(mapPins.version, version)))
			.run()
	})
}

export function deleteMapPin(db: AppDb, ctx: AuthCtx, raw: MapPinRefInput): void {
	const input = parseInput(mapPinRefInput, raw)
	db.transaction((tx) => {
		const pin = pinForWrite(tx, ctx, input)
		tx.delete(mapPins).where(eq(mapPins.id, pin.id)).run()
	})
}
