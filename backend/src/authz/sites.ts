// Who may do what with historic sites and trips. Every rule of the feature lives here.
// It depends on the user's map right (AuthCtx.mapAccess), not on the role; only admins are special.
//
//   admin   manage every site
//   write   own sites: manage; `household` sites: edit; other `private` ones: nothing, or view with a grant
//   read    view own, `household` and granted sites; visits and trips read-only
//   none    granted sites only, view only, without visits; no trips
//
// "Cannot see" and "does not exist" are the same answer (404); a visible site below the needed level is 403.
// `siteLevel` and `visibleSitesWhere` are twins: keep them in sync by hand.
import { eq, or, type SQL, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { SiteLevel } from 'shared/src/sites/types'
import type { DbOrTx } from '../db/client'
import { type Site, siteGrants, sites, type Trip } from '../db/schema'
import { ItemsError } from '../items/errors'
import type { AuthCtx } from './ctx'

const RANK: Record<SiteLevel | 'none', number> = { none: 0, view: 1, edit: 2, manage: 3 }

export const siteAtLeast = (level: SiteLevel | 'none', min: SiteLevel): boolean =>
	RANK[level] >= RANK[min]

/** `granted`: the caller has a row in site_grants for this site. */
export function siteLevel(
	ctx: AuthCtx,
	site: Pick<Site, 'createdBy' | 'visibility'>,
	granted: boolean,
): SiteLevel | 'none' {
	if (ctx.role === 'admin') return 'manage'
	if (ctx.mapAccess !== 'none') {
		const own = site.createdBy === ctx.userId
		if (own || site.visibility === 'household') {
			if (ctx.mapAccess === 'read') return 'view'
			return own ? 'manage' : 'edit'
		}
	}
	return granted ? 'view' : 'none'
}

/** `sites` or an alias of it. */
export type SitesTableLike = {
	id: AnySQLiteColumn
	createdBy: AnySQLiteColumn
	visibility: AnySQLiteColumn
}

/** True exactly for the sites where `siteLevel` is not `none`. AND it into every list of sites. */
export function visibleSitesWhere(ctx: AuthCtx, table: SitesTableLike = sites): SQL {
	if (ctx.role === 'admin') return sql`1 = 1`
	const granted = sql`${table.id} in (select ${siteGrants.siteId} from ${siteGrants} where ${eq(siteGrants.principalId, ctx.userId)})`
	if (ctx.mapAccess === 'none') return granted
	// created_by is nullable; coalesce keeps the predicate two-valued.
	return sql`(${or(
		sql`coalesce(${table.createdBy} = ${ctx.userId}, 0)`,
		eq(table.visibility, 'household'),
		granted,
	)})`
}

export type LeveledSite = { site: Site; level: SiteLevel }

/** The site with the caller's level, or null when it does not exist or the level is below `min`. */
export function loadSiteForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	siteId: string,
	min: SiteLevel = 'view',
): LeveledSite | null {
	const site = db.select().from(sites).where(eq(sites.id, siteId)).get()
	if (!site) return null
	const granted = !!db
		.select({ siteId: siteGrants.siteId })
		.from(siteGrants)
		.where(sql`${siteGrants.siteId} = ${siteId} and ${siteGrants.principalId} = ${ctx.userId}`)
		.get()
	const level = siteLevel(ctx, site, granted)
	if (level === 'none' || !siteAtLeast(level, min)) return null
	return { site, level }
}

/** SITE_NOT_FOUND (404) when invisible, SITE_FORBIDDEN (403) when visible but below `min`. */
export function requireSiteForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	siteId: string,
	min: SiteLevel = 'view',
): LeveledSite {
	const found = loadSiteForCtx(db, ctx, siteId)
	if (!found) throw new ItemsError(404, 'SITE_NOT_FOUND')
	if (!siteAtLeast(found.level, min)) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return found
}

/**
 * Whether the map has anything for the user: the right itself, or a single shared site.
 * For the navigation; the lists decide on their own.
 */
export const canOpenMap = (db: DbOrTx, ctx: AuthCtx): boolean =>
	ctx.mapAccess !== 'none' ||
	!!db
		.select({ siteId: siteGrants.siteId })
		.from(siteGrants)
		.where(eq(siteGrants.principalId, ctx.userId))
		.limit(1)
		.get()

export const canCreateSite = (ctx: AuthCtx): boolean => ctx.mapAccess === 'write'

/** Visits are the family's diary: dates, counts, notes and which photo belongs to which visit. */
export const canSeeVisits = (ctx: AuthCtx): boolean => ctx.mapAccess !== 'none'

/** Everyone who writes on the map may edit every trip. */
export const canEditTrips = (ctx: AuthCtx): boolean => ctx.mapAccess === 'write'

export function requireTrips(ctx: AuthCtx, need: 'read' | 'write'): void {
	const allowed = need === 'write' ? canEditTrips(ctx) : ctx.mapAccess !== 'none'
	if (!allowed) throw new ItemsError(403, 'TRIP_FORBIDDEN')
}

/** Only its creator or an admin deletes a trip. */
export const canDeleteTrip = (ctx: AuthCtx, trip: Pick<Trip, 'createdBy'>): boolean =>
	ctx.role === 'admin' || (canEditTrips(ctx) && trip.createdBy === ctx.userId)
