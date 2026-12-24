// Public links to one item or site (../shares): who may make them, and what an anonymous visitor may reach.
// Sharing needs `manage` on the target. A link lives on its creator's right: it stops working while the
// creator is disabled or no longer has `manage` (owner change, lost map right), and never opens anything else.
import { and, eq, isNull } from 'drizzle-orm'
import type { ShareTarget } from 'shared/src/shares/types'
import type { DbOrTx } from '../db/client'
import { type Item, type ShareLink, type Site, users } from '../db/schema'
import { type AuthCtx, effectiveMapAccess } from './ctx'
import { loadItemForCtx, requireItemForCtx } from './load'
import { loadSiteForCtx, requireSiteForCtx } from './sites'

/** 404 when the target is invisible, 403 below `manage`. */
export function requireShareTarget(db: DbOrTx, ctx: AuthCtx, target: ShareTarget): void {
	if (target.kind === 'item') requireItemForCtx(db, ctx, target.id, 'manage')
	else requireSiteForCtx(db, ctx, target.id, 'manage')
}

export type SharedTarget = { kind: 'item'; item: Item } | { kind: 'site'; site: Site }

/** What the link opens, or null while its creator may not share the target. Expiry and password are checked in ../shares. */
export function loadSharedTarget(
	db: DbOrTx,
	link: Pick<ShareLink, 'itemId' | 'siteId' | 'createdBy'>,
): SharedTarget | null {
	const creator = db
		.select({ role: users.role, mapAccess: users.mapAccess })
		.from(users)
		.where(and(eq(users.id, link.createdBy), isNull(users.disabledAt)))
		.get()
	if (!creator) return null
	const ctx: AuthCtx = {
		userId: link.createdBy,
		role: creator.role,
		mapAccess: effectiveMapAccess(creator.role, creator.mapAccess),
	}
	if (link.itemId) {
		const found = loadItemForCtx(db, ctx, link.itemId, 'manage')
		return found && { kind: 'item', item: found.item }
	}
	const found = link.siteId ? loadSiteForCtx(db, ctx, link.siteId, 'manage') : null
	return found && { kind: 'site', site: found.site }
}
