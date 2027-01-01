// The portions of a split stock item as one user sees them. Pure.
import { isLowStock } from 'shared/src/items/constants'
import type { StockPortion } from 'shared/src/items/types'
import { m } from 'shared/src/paraglide/messages'

/** A portion as a choice value: its user id, or `shared`. */
export const portionKey = (p: Pick<StockPortion, 'userId'>) => p.userId ?? 'shared'

export const ownPortion = (portions: readonly StockPortion[], userId: string) =>
	portions.find((p) => p.userId === userId)

export const sharedPortion = (portions: readonly StockPortion[]) =>
	portions.find((p) => p.userId === null)

/** What −1 / +1 and the dialog change: the own portion, else the shared one. */
export const defaultPortion = (portions: readonly StockPortion[], userId: string) =>
	ownPortion(portions, userId) ?? sharedPortion(portions)

/** Own first, then shared, then the others (already by name). */
export function orderedPortions(portions: readonly StockPortion[], userId: string) {
	const rank = (p: StockPortion) => (p.userId === userId ? 0 : p.userId === null ? 1 : 2)
	return Array.from(portions).sort((a, b) => rank(a) - rank(b))
}

/** The portions that make the item low for this user: other people's never count. */
export const lowPortions = (portions: readonly StockPortion[], userId: string) =>
	orderedPortions(portions, userId).filter(
		(p) => (p.userId === null || p.userId === userId) && isLowStock(p),
	)

export const portionLabel = (p: Pick<StockPortion, 'userId' | 'name'>, userId: string) =>
	p.userId === null
		? m.stock_portion_shared()
		: p.userId === userId
			? m.stock_portion_me()
			: p.name
