// Who may do what with the family's pins on the map. They have no owner and no
// visibility of their own: the map right of the role decides for all of them.
//
//   write   see, create, change and delete every pin
//   read    see every pin
//   none    nothing, not even on a map opened for a shared site
import { eq, type SQL, sql } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import { type MapPin, mapPins } from '../db/schema'
import { ItemsError } from '../items/errors'
import { can, requireCan } from './actions'
import type { AuthCtx } from './ctx'

/** AND it into every list of pins. */
export const visibleMapPinsWhere = (ctx: AuthCtx): SQL =>
	can(ctx, 'map.read') ? sql`1 = 1` : sql`1 = 0`

export const requireCreateMapPin = (ctx: AuthCtx): void => requireCan(ctx, 'map.write')

/** MAP_PIN_NOT_FOUND (404) when missing or invisible, 403 when visible but read-only. */
export function requireMapPinForEdit(db: DbOrTx, ctx: AuthCtx, id: string): MapPin {
	const pin = db
		.select()
		.from(mapPins)
		.where(sql`${eq(mapPins.id, id)} and ${visibleMapPinsWhere(ctx)}`)
		.get()
	if (!pin) throw new ItemsError(404, 'MAP_PIN_NOT_FOUND')
	requireCan(ctx, 'map.write')
	return pin
}
