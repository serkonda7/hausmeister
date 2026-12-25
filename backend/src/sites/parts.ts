// Parts of a site with their own position. Like sources, writing them doesn't
// touch the site's version.
import { asc, eq } from 'drizzle-orm'
import { SITE_PARTS_MAX } from 'shared/src/sites/constants'
import {
	type AddPartInput,
	addPartInput,
	byIdInput,
	type UpdatePartInput,
	updatePartInput,
} from 'shared/src/sites/inputs'
import type { SitePartRow } from 'shared/src/sites/types'
import type { AuthCtx } from '../authz/ctx'
import { loadSiteForCtx, requireSiteForCtx, siteAtLeast } from '../authz/sites'
import type { AppDb, DbOrTx } from '../db/client'
import { siteParts } from '../db/schema'
import { ItemsError, parseInput } from '../items/errors'

/** In the order they were added: the UUIDv7 ids break ties within one import. */
export function sitePartList(db: DbOrTx, siteId: string): SitePartRow[] {
	return db
		.select({
			id: siteParts.id,
			name: siteParts.name,
			note: siteParts.note,
			lat: siteParts.lat,
			lng: siteParts.lng,
		})
		.from(siteParts)
		.where(eq(siteParts.siteId, siteId))
		.orderBy(asc(siteParts.createdAt), asc(siteParts.id))
		.all()
}

export function addPart(db: AppDb, ctx: AuthCtx, raw: AddPartInput): { id: string } {
	const input = parseInput(addPartInput, raw)
	return db.transaction((tx) => {
		const { site } = requireSiteForCtx(tx, ctx, input.siteId, 'edit')
		if (sitePartList(tx, site.id).length >= SITE_PARTS_MAX) {
			throw new ItemsError(409, 'SITE_PART_LIMIT', String(SITE_PARTS_MAX))
		}
		return tx
			.insert(siteParts)
			.values({
				siteId: site.id,
				name: input.name,
				note: input.note ?? null,
				lat: input.lat,
				lng: input.lng,
				createdBy: ctx.userId,
			})
			.returning({ id: siteParts.id })
			.get()
	})
}

/** 404 when unknown or its site is invisible, 403 below `edit`. */
function requirePartForEdit(db: DbOrTx, ctx: AuthCtx, partId: string) {
	const part = db.select().from(siteParts).where(eq(siteParts.id, partId)).get()
	const found = part && loadSiteForCtx(db, ctx, part.siteId)
	if (!part || !found) throw new ItemsError(404, 'SITE_PART_NOT_FOUND')
	if (!siteAtLeast(found.level, 'edit')) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return part
}

export function updatePart(db: AppDb, ctx: AuthCtx, raw: UpdatePartInput): void {
	const input = parseInput(updatePartInput, raw)
	db.transaction((tx) => {
		const part = requirePartForEdit(tx, ctx, input.id)
		tx.update(siteParts)
			.set({
				name: input.name,
				note: input.note === undefined ? part.note : input.note,
				lat: input.lat,
				lng: input.lng,
			})
			.where(eq(siteParts.id, part.id))
			.run()
	})
}

export function deletePart(db: AppDb, ctx: AuthCtx, raw: { id: string }): void {
	const input = parseInput(byIdInput, raw)
	db.transaction((tx) => {
		const part = requirePartForEdit(tx, ctx, input.id)
		tx.delete(siteParts).where(eq(siteParts.id, part.id)).run()
	})
}
