// Item permission levels and their resolution rules.
// Pure functions: no database access. The SQL twin of `itemLevel` lives in
// ./predicates.ts; keep the two in sync by hand.
import { isGoneStatus, type ItemStatus } from 'shared/src/items/constants'
import type { Caller } from 'shared/src/roles/rights'
import type { GrantLevel, Item, ItemGrant } from '../db/schema'
import { can } from './actions'
import type { AuthCtx } from './ctx'

/** What the item rules read of the caller. */
type ItemCaller = AuthCtx

/** `none < view < use < edit < manage`. */
const LEVELS = ['none', 'view', 'use', 'edit', 'manage'] as const
export type Level = (typeof LEVELS)[number]
/** Any level that lets the caller see the item at all. */
export type VisibleLevel = Exclude<Level, 'none'>

const RANK: Record<Level, number> = { none: 0, view: 1, use: 2, edit: 3, manage: 4 }

export const atLeast = (lvl: Level, min: Level): boolean => RANK[lvl] >= RANK[min]
const maxLevel = (a: Level, b: Level): Level => (RANK[a] >= RANK[b] ? a : b)
const minLevel = (a: Level, b: Level): Level => (RANK[a] <= RANK[b] ? a : b)

/** Grant levels (as stored in item_grants.level) that are >= min. */
export function grantLevelsAtLeast(min: Level): GrantLevel[] {
	return LEVELS.filter((l): l is GrantLevel => l !== 'none' && atLeast(l, min))
}

/** The highest level the caller's role can ever reach on an item: without `items.write` nobody edits, not even through a grant. */
export const levelCeiling = (caller: Caller): Level =>
	caller.admin || can(caller, 'items.write') ? 'manage' : 'use'

/** The item columns the resolution rules read. Any item row (or a select of these) fits. */
export type ItemAuthFields = Pick<Item, 'id' | 'ownerKind' | 'ownerId' | 'visibility'>

/**
 * A grant as the rules need it. Pass the grants of the one item being resolved;
 * a grant that carries an `itemId` of a different item is ignored (never counted).
 */
export type GrantRef = Pick<ItemGrant, 'principalId' | 'level'> & {
	itemId?: string
}

function ownsItem(ctx: ItemCaller, item: Pick<Item, 'ownerKind' | 'ownerId'>): boolean {
	return item.ownerKind === 'user' && item.ownerId === ctx.userId
}

/** The highest direct grant, before applying the role ceiling. */
function grantLevel(
	ctx: Pick<AuthCtx, 'userId'>,
	grants: readonly GrantRef[],
	itemId?: string,
): Level {
	let lvl: Level = 'none'
	for (const g of grants) {
		if (itemId !== undefined && g.itemId !== undefined && g.itemId !== itemId) continue
		if (g.principalId === ctx.userId) lvl = maxLevel(lvl, g.level)
	}
	return lvl
}

/**
 * The caller's level on one item:
 * admins are always `manage`; otherwise the maximum of ownership, what the role
 * allows on household items and the grants, then capped at the role's ceiling.
 * `grants` are that item's grants (all of them, or only the ones for ctx).
 */
export function itemLevel(
	ctx: ItemCaller,
	item: ItemAuthFields,
	grants: readonly GrantRef[],
): Level {
	if (ctx.admin) return 'manage'

	let lvl: Level = 'none'
	if (ownsItem(ctx, item)) lvl = 'manage'
	else if (can(ctx, 'items.read')) {
		if (item.ownerKind === 'household') lvl = can(ctx, 'items.write') ? 'edit' : 'view'
		else if (item.visibility === 'household') lvl = 'view'
	}

	lvl = maxLevel(lvl, grantLevel(ctx, grants, item.id))
	return minLevel(lvl, levelCeiling(ctx))
}

/** Price and receipts are visible from `edit` up. */
export const canSeeMoney = (lvl: Level): boolean => atLeast(lvl, 'edit')

/**
 * Who may change an item's owner directly, without the new owner accepting: an admin, or the item's direct user owner.
 * Everyone else with `manage` offers a transfer instead (../transfers), or a grantee could take the item and lock the owner out.
 * Which owners may be picked is checked separately.
 */
export function canChangeOwner(ctx: AuthCtx, item: Pick<Item, 'ownerKind' | 'ownerId'>): boolean {
	if (ctx.admin) return true
	return can(ctx, 'items.write') && item.ownerKind === 'user' && item.ownerId === ctx.userId
}

export function canChangeStatus(level: Level, from: ItemStatus, to: ItemStatus) {
	return atLeast(level, isGoneStatus(from) || isGoneStatus(to) ? 'manage' : 'use')
}
