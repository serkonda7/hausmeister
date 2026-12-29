// The filters users saved for the app's tables. Everyone only has their own.
import { and, eq } from 'drizzle-orm'
import type { SavedFilter, SavedFilterTable } from 'shared/src/saved-filters'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb } from '../db/client'
import { savedFilters } from '../db/schema'

export function listSavedFilters(db: AppDb, ctx: AuthCtx, table: SavedFilterTable): SavedFilter[] {
	return db
		.select({ name: savedFilters.name, values: savedFilters.values })
		.from(savedFilters)
		.where(and(eq(savedFilters.userId, ctx.userId), eq(savedFilters.table, table)))
		.all()
		.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
}

/** Replaces the one with the same name. */
export function saveFilter(
	db: AppDb,
	ctx: AuthCtx,
	table: SavedFilterTable,
	{ name, values }: SavedFilter,
): void {
	db.insert(savedFilters)
		.values({ userId: ctx.userId, table, name, values })
		.onConflictDoUpdate({
			target: [savedFilters.userId, savedFilters.table, savedFilters.name],
			set: { values },
		})
		.run()
}

/** Also fine when another device already deleted it. */
export function deleteSavedFilter(
	db: AppDb,
	ctx: AuthCtx,
	table: SavedFilterTable,
	name: string,
): void {
	db.delete(savedFilters)
		.where(
			and(
				eq(savedFilters.userId, ctx.userId),
				eq(savedFilters.table, table),
				eq(savedFilters.name, name),
			),
		)
		.run()
}
