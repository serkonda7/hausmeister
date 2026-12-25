// Who may do what with the entries of the bibliography. They have no visibility
// of their own, it follows from the sites that cite them:
//
//   view   own entries, and those cited in a site the caller sees
//   edit   needs the map right `write`: own entries, and those cited in a site the caller may edit
//
// The scanned copy of an entry (bibliography/documents.ts) is seen and added by the
// same rules. Changing or deleting it is for whoever uploaded it or created the
// entry: anyone who sees an entry can cite it in a site of their own.
// Admins see and edit all. An entry the caller cannot see answers 404, also when
// it is cited somewhere hidden.
import { and, eq, or, type SQL, sql } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import {
	bibliography,
	type BibliographyDocument,
	type BibliographyEntry,
	sites,
	siteSources,
} from '../db/schema'
import { ItemsError } from '../items/errors'
import type { AuthCtx } from './ctx'
import { canCreateSite, editableSitesWhere, visibleSitesWhere } from './sites'

const citedIn = (sitesWhere: SQL) =>
	sql`${bibliography.id} in (select ${siteSources.entryId} from ${siteSources} inner join ${sites} on ${sites.id} = ${siteSources.siteId} where ${siteSources.entryId} is not null and ${sitesWhere})`

/** created_by is nullable; coalesce keeps the predicate two-valued. */
const own = (ctx: AuthCtx) => sql`coalesce(${bibliography.createdBy} = ${ctx.userId}, 0)`

/** AND it into every list of entries. */
export function visibleEntriesWhere(ctx: AuthCtx): SQL {
	if (ctx.admin) return sql`1 = 1`
	return sql`(${or(own(ctx), citedIn(visibleSitesWhere(ctx)))})`
}

export function editableEntriesWhere(ctx: AuthCtx): SQL {
	if (ctx.admin) return sql`1 = 1`
	if (!canCreateEntry(ctx)) return sql`1 = 0`
	return sql`(${or(own(ctx), citedIn(editableSitesWhere(ctx)))})`
}

/** For an entry the caller has already been allowed to see. */
export const canEditEntry = (db: DbOrTx, ctx: AuthCtx, entryId: string): boolean =>
	!!db
		.select({ id: bibliography.id })
		.from(bibliography)
		.where(and(eq(bibliography.id, entryId), editableEntriesWhere(ctx)))
		.get()

/** For a scanned copy of an entry the caller has already been allowed to see. */
export const canEditDocument = (
	ctx: AuthCtx,
	entry: Pick<BibliographyEntry, 'createdBy'>,
	document: Pick<BibliographyDocument, 'createdBy'>,
): boolean =>
	ctx.admin ||
	(canCreateEntry(ctx) && (entry.createdBy === ctx.userId || document.createdBy === ctx.userId))

export const canCreateEntry = (ctx: AuthCtx): boolean => canCreateSite(ctx)

/** BIBLIOGRAPHY_NOT_FOUND (404) when invisible, BIBLIOGRAPHY_FORBIDDEN (403) when visible but not editable. */
export function requireEntryForCtx(
	db: DbOrTx,
	ctx: AuthCtx,
	entryId: string,
	min: 'view' | 'edit' = 'view',
): BibliographyEntry {
	const entry = db
		.select()
		.from(bibliography)
		.where(and(eq(bibliography.id, entryId), visibleEntriesWhere(ctx)))
		.get()
	if (!entry) throw new ItemsError(404, 'BIBLIOGRAPHY_NOT_FOUND')
	if (min === 'edit' && !canEditEntry(db, ctx, entry.id))
		throw new ItemsError(403, 'BIBLIOGRAPHY_FORBIDDEN')
	return entry
}
