// Who may do what with historic sites. Every rule of the feature lives here.
// It depends on the map right of the user's role; only admins are special.
//
//   admin   manage every site
//   write   own sites: manage; `household` sites: edit; other `private` ones: nothing, or view with a grant
//   read    view own, `household` and granted sites
//   none    granted sites only, view only
//
// "Cannot see" and "does not exist" are the same answer (404); a visible site below the needed level is 403.
// `siteLevel` and `visibleSitesWhere` are twins: keep them in sync by hand.
import { eq, or, type SQL, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { ItemsErrorCode } from 'shared/src/items/errors'
import type { SiteLevel } from 'shared/src/sites/types'
import type { DbOrTx } from '../db/client'
import { type Site, siteGrants, sites } from '../db/schema'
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
	if (ctx.admin) return 'manage'
	if (ctx.rights.map !== 'none') {
		const own = site.createdBy === ctx.userId
		if (own || site.visibility === 'household') {
			if (ctx.rights.map === 'read') return 'view'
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
	if (ctx.admin) return sql`1 = 1`
	const granted = sql`${table.id} in (select ${siteGrants.siteId} from ${siteGrants} where ${eq(siteGrants.principalId, ctx.userId)})`
	if (ctx.rights.map === 'none') return granted
	// created_by is nullable; coalesce keeps the predicate two-valued.
	return sql`(${or(
		sql`coalesce(${table.createdBy} = ${ctx.userId}, 0)`,
		eq(table.visibility, 'household'),
		granted,
	)})`
}

/** True exactly for the sites where `siteLevel` is at least `edit`; a grant never gives that. */
export function editableSitesWhere(ctx: AuthCtx, table: SitesTableLike = sites): SQL {
	if (ctx.admin) return sql`1 = 1`
	if (ctx.rights.map !== 'write') return sql`1 = 0`
	return sql`(${or(
		sql`coalesce(${table.createdBy} = ${ctx.userId}, 0)`,
		eq(table.visibility, 'household'),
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
 * A photo, source or part of a site, to be changed: `notFound` (404) when there is no such row
 * or its site is invisible, SITE_FORBIDDEN (403) below `edit`.
 */
export function requireSiteChildForEdit<T extends { siteId: string }>(
	db: DbOrTx,
	ctx: AuthCtx,
	row: T | undefined,
	notFound: ItemsErrorCode,
): T {
	const found = row && loadSiteForCtx(db, ctx, row.siteId)
	if (!found) throw new ItemsError(404, notFound)
	if (!siteAtLeast(found.level, 'edit')) throw new ItemsError(403, 'SITE_FORBIDDEN')
	return row
}

/**
 * Whether the map has anything for the user: the right itself, or a single shared site.
 * For the navigation; the lists decide on their own.
 */
export const canOpenMap = (db: DbOrTx, ctx: AuthCtx): boolean =>
	ctx.rights.map !== 'none' ||
	!!db
		.select({ siteId: siteGrants.siteId })
		.from(siteGrants)
		.where(eq(siteGrants.principalId, ctx.userId))
		.limit(1)
		.get()

export const canCreateSite = (ctx: AuthCtx): boolean => ctx.rights.map === 'write'
