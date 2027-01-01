// Stock: adjustments at `use` (used up, restocked, counted), splitting into per-person portions at `edit`, the stock ledger (stock_moves) and low-stock alerts.
// An item is low on stock when min_quantity is set and quantity is below it. A split item has no minimum of its own: each portion has one (./portions.ts).
// Falling below a minimum notifies once (the portion's user, else the item's owners); climbing back withdraws unread notices.
// Stock changes add up, so adjustments need no version (two phones taking one screw each both count); the item's version still goes up.

import { and, eq, isNull, sql } from 'drizzle-orm'
import { isLowStock, type StockReason } from 'shared/src/items/constants'
import {
	type AdjustStockInput,
	adjustStockInput,
	type SplitStockInput,
	splitStockInput,
} from 'shared/src/items/inputs'
import { requireItemForCtx, usersWhoSee } from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { type Item, items, itemStocks, itemTypes, notifications, stockMoves } from '../db/schema'
import { recordEvent } from '../history/record'
import { assertVersion, writeVersioned } from '../items/access'
import { ItemsError, parseInput } from '../items/errors'
import { notify, ownerAudience, portionWhere, withdrawNotices } from '../notifications/service'

type StockState = { quantity: number; minQuantity: number | null }
type Portion = StockState & { userId: string | null }
/** What a minimum applies to: a portion (`portion` = user id, null = shared) or the unsplit item (no `portion`). */
type Level = StockState & { portion?: string | null }
type StockItem = Pick<Item, 'id' | 'ownerKind' | 'ownerId' | 'visibility' | 'unit'>

/** Rounds away float noise (0.1 + 0.2) at six decimals. */
const round = (n: number) => Math.round(n * 1e6) / 1e6
const sum = (ns: readonly number[]) => round(ns.reduce((a, b) => a + b, 0))
const levelOf = ({ userId, quantity, minQuantity }: Portion): Level => ({
	portion: userId,
	quantity,
	minQuantity,
})

function recordMove(
	tx: DbOrTx,
	ctx: AuthCtx,
	move: Pick<
		typeof stockMoves.$inferInsert,
		'itemId' | 'delta' | 'quantityAfter' | 'reason' | 'note' | 'portionUserId'
	>,
) {
	tx.insert(stockMoves)
		.values({ ...move, delta: round(move.delta), userId: ctx.userId })
		.run()
}

/** Notifies about what just became low and withdraws the notices of what no longer is. */
function alertLowStock(
	tx: DbOrTx,
	ctx: AuthCtx,
	item: StockItem,
	before: readonly Level[],
	after: readonly Level[],
) {
	const lowIn = (levels: readonly Level[], portion: Level['portion']) =>
		levels.some((l) => l.portion === portion && isLowStock(l))
	for (const { portion, quantity, minQuantity } of before)
		if (isLowStock({ quantity, minQuantity }) && !lowIn(after, portion))
			withdrawNotices(tx, item.id, 'stock.low', undefined, portionWhere(portion))
	for (const level of after) {
		const { portion, quantity, minQuantity } = level
		if (!isLowStock(level) || lowIn(before, portion)) continue
		notify(tx, {
			// A personal portion is only its person's business, and only while they can see the item.
			userIds: portion ? [...usersWhoSee(tx, item, [portion])] : ownerAudience(tx, item),
			exclude: ctx.userId,
			kind: 'stock.low',
			itemId: item.id,
			payload: {
				quantity,
				minQuantity,
				unit: item.unit,
				...(portion === undefined ? {} : { portion }),
			},
			once: and(isNull(notifications.readAt), portionWhere(portion)),
		})
	}
}

/**
 * Records a quantity or minimum change of an unsplit item made by any write path: a ledger row when the quantity changed, and the low-stock notice when the item just became low (withdrawn when it no longer is).
 * Call inside the transaction.
 */
export function recordStockChange(
	tx: DbOrTx,
	ctx: AuthCtx,
	item: StockItem,
	before: StockState,
	after: StockState,
	reason: StockReason,
	note: string | null = null,
) {
	if (after.quantity !== before.quantity)
		recordMove(tx, ctx, {
			itemId: item.id,
			delta: after.quantity - before.quantity,
			quantityAfter: after.quantity,
			reason,
			note,
		})
	alertLowStock(tx, ctx, item, [before], [after])
}

const portionRows = (tx: DbOrTx, itemId: string) =>
	tx.select().from(itemStocks).where(eq(itemStocks.itemId, itemId)).all()

const plain = ({ userId, quantity, minQuantity }: Portion): Portion => ({
	userId,
	quantity,
	minQuantity,
})
/** Shared first, then by user id, so equal splits compare equal. */
const ordered = (list: readonly Portion[]) =>
	list.map(plain).sort((a, b) => (a.userId ?? '').localeCompare(b.userId ?? ''))

function recordSplit(
	tx: DbOrTx,
	actorId: string | null,
	itemId: string,
	from: Portion[],
	to: Portion[],
) {
	recordEvent(tx, {
		actorId,
		action: 'item.stock_split',
		itemId,
		diff: { portions: { from, to } },
	})
}

/** Sum of the minimums; null if no portion has one. */
const minimumSum = (list: readonly Portion[]) => {
	const mins = list.flatMap((p) => (p.minQuantity === null ? [] : [p.minQuantity]))
	return mins.length ? sum(mins) : null
}

/**
 * Ends the split of an item that is no longer tracked as stock: the total stays, there is no minimum.
 * Does nothing for an unsplit item. The item's version is the caller's to bump.
 */
export function endSplit(tx: DbOrTx, actorId: string | null, itemId: string): boolean {
	const before = ordered(portionRows(tx, itemId))
	if (before.length === 0) return false
	tx.delete(itemStocks).where(eq(itemStocks.itemId, itemId)).run()
	withdrawNotices(tx, itemId, 'stock.low')
	recordSplit(tx, actorId, itemId, before, [])
	return true
}

/** endSplit for every item of a type that stopped being stock, with a version bump. */
export function endSplitsOfType(tx: DbOrTx, actorId: string | null, typeId: string) {
	const split = tx
		.selectDistinct({ id: items.id })
		.from(items)
		.innerJoin(itemStocks, eq(itemStocks.itemId, items.id))
		.where(eq(items.typeId, typeId))
		.all()
	for (const { id } of split) {
		endSplit(tx, actorId, id)
		tx.update(items)
			.set({ version: sql`${items.version} + 1` })
			.where(eq(items.id, id))
			.run()
	}
}

export function splitStock(db: AppDb, ctx: AuthCtx, raw: SplitStockInput): { version: number } {
	const input = parseInput(splitStockInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'edit')
		assertVersion(item, input.version)
		const next = ordered(
			input.portions.map((p) => ({
				userId: p.userId,
				quantity: round(p.quantity),
				minQuantity: p.minQuantity,
			})),
		)
		if (new Set(next.map((p) => p.userId)).size !== next.length)
			throw new ItemsError(422, 'STOCK_SPLIT_INVALID')
		const type = tx
			.select({ tracking: itemTypes.tracking })
			.from(itemTypes)
			.where(eq(itemTypes.id, item.typeId))
			.get()
		if (type?.tracking !== 'stock') throw new ItemsError(422, 'STOCK_NOT_TRACKED')
		const before = ordered(portionRows(tx, item.id))
		const known = new Set(before.map((p) => p.userId))
		const added = next.flatMap((p) => (p.userId && !known.has(p.userId) ? [p.userId] : []))
		if (usersWhoSee(tx, item, added).size !== added.length)
			throw new ItemsError(422, 'STOCK_USER_INVALID')
		if (JSON.stringify(before) === JSON.stringify(next)) return { version: item.version }

		const quantity = sum((next.length ? next : before).map((p) => p.quantity))
		const minQuantity = next.length ? null : minimumSum(before)
		tx.delete(itemStocks).where(eq(itemStocks.itemId, item.id)).run()
		if (next.length)
			tx.insert(itemStocks)
				.values(next.map((p) => ({ itemId: item.id, ...p })))
				.run()
		const version = writeVersioned(tx, item.id, item.version, { quantity, minQuantity })

		const move = { itemId: item.id, quantityAfter: quantity, reason: 'edited' as const }
		if (before.length && next.length) {
			const old = new Map(before.map((p) => [p.userId, p.quantity]))
			const now = new Map(next.map((p) => [p.userId, p.quantity]))
			for (const userId of new Set([...old.keys(), ...now.keys()])) {
				const delta = round((now.get(userId) ?? 0) - (old.get(userId) ?? 0))
				if (delta !== 0) recordMove(tx, ctx, { ...move, delta, portionUserId: userId })
			}
		} else if (quantity !== item.quantity)
			recordMove(tx, ctx, { ...move, delta: quantity - item.quantity })

		alertLowStock(
			tx,
			ctx,
			item,
			before.length ? before.map(levelOf) : [item],
			next.length ? next.map(levelOf) : [{ quantity, minQuantity }],
		)
		recordSplit(tx, ctx.userId, item.id, before, next)
		return { version }
	})
}

export type StockResult = { quantity: number; version: number; lowStock: boolean }

export function adjustStock(db: AppDb, ctx: AuthCtx, raw: AdjustStockInput): StockResult {
	const input = parseInput(adjustStockInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'use')
		const portions = portionRows(tx, item.id)
		let portion: (typeof portions)[number] | undefined
		if (portions.length === 0) {
			if (input.portion !== undefined) throw new ItemsError(409, 'STOCK_PORTION_NOT_FOUND')
		} else {
			const find = (userId: string | null) => portions.find((p) => p.userId === userId)
			if (input.portion === undefined) {
				portion = find(ctx.userId) ?? find(null)
				if (!portion) throw new ItemsError(422, 'STOCK_PORTION_REQUIRED')
			} else {
				portion = find(input.portion)
				if (!portion) throw new ItemsError(409, 'STOCK_PORTION_NOT_FOUND')
			}
		}

		// What changes: the portion of a split item, else the item.
		const before: Level = portion
			? levelOf(portion)
			: { quantity: item.quantity, minQuantity: item.minQuantity }
		const next = round(input.quantity ?? before.quantity + (input.delta ?? 0))
		if (next < 0) throw new ItemsError(422, 'STOCK_NEGATIVE')
		if (next === before.quantity)
			return { quantity: item.quantity, version: item.version, lowStock: isLowStock(before) }
		const after: Level = { ...before, quantity: next }
		const total = portion
			? sum(portions.map((p) => (p.id === portion.id ? next : p.quantity)))
			: next
		const note = input.note ?? null
		if (portion) {
			tx.update(itemStocks).set({ quantity: next }).where(eq(itemStocks.id, portion.id)).run()
		}
		const version = writeVersioned(tx, item.id, item.version, { quantity: total })
		recordMove(tx, ctx, {
			itemId: item.id,
			delta: next - before.quantity,
			quantityAfter: total,
			reason: input.reason,
			note,
			portionUserId: portion?.userId ?? null,
		})
		alertLowStock(tx, ctx, item, [before], [after])
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.stock_adjusted',
			itemId: item.id,
			diff: {
				quantity: { from: before.quantity, to: next },
				reason: input.reason,
				...(note ? { note } : {}),
				...(portion ? { portion: portion.userId } : {}),
			},
		})
		return { quantity: total, version, lowStock: isLowStock(after) }
	})
}
