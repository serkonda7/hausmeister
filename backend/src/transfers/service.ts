// Ownership transfers: gifts and hand-me-downs between people, with the new owner's consent.
//
//   start    manage on the item. Target: an active non-guest user, not the current owner.
//            Someone who is neither an admin nor the item's direct user owner may not offer it to themselves.
//            One pending transfer per item.
//   accept / decline
//            the recipient.
//            They need not see the item yet (it was offered to them on purpose), so the offer shows its name; accepting fails as TRANSFER_STALE (and the offer is withdrawn) when the owner changed in the meantime.
//   cancel   whoever started it, or anyone with manage on the item.
//   force    admins: completes a pending transfer without waiting.
// Visibility stays as it is (users may own private items).
// Grants and loans are kept.
// Every step is an item event; the owner change itself is item.owner_changed with reason "transfer".
// The owners hear about offers started by someone else; the new owner and the starter about the outcome.
import { and, asc, eq, type SQL } from 'drizzle-orm'
import { m } from 'shared/src/paraglide/messages'
import {
	type StartTransferInput,
	startTransferInput,
	type TransferActions,
	type TransferListRow,
	type TransferOverview,
	type TransferRow,
	transferRefInput,
} from 'shared/src/transfers/types'
import { userName, userNames } from '../auth/names'
import {
	atLeast,
	canChangeOwner,
	itemLevels,
	type Level,
	requireItemForCtx,
	validateOwner,
} from '../authz'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { type Item, items, type Transfer, transfers } from '../db/schema'
import { recordEvent } from '../history/record'
import { writeVersioned } from '../items/access'
import { forbidden, ItemsError, parseInput } from '../items/errors'
import { linkedItems } from '../items/linked'
import { notify } from '../notifications/service'
import { ownerRefs } from '../search/query'

const isRecipient = (ctx: AuthCtx, t: Transfer) => t.toOwnerId === ctx.userId

function actionsFor(ctx: AuthCtx, t: Transfer, level: Level): TransferActions {
	const pending = t.status === 'pending'
	const recipient = isRecipient(ctx, t)
	return {
		accept: pending && recipient,
		decline: pending && recipient,
		cancel: pending && (t.createdBy === ctx.userId || atLeast(level, 'manage')),
		force: pending && ctx.role === 'admin' && !recipient,
	}
}

type Loaded = { t: Transfer; item: Item; level: Level }

/** TRANSFER_NOT_FOUND unless the caller is involved (recipient, starter) or manages the item. */
function loadTransfer(db: DbOrTx, ctx: AuthCtx, transferId: string): Loaded {
	const t = db.select().from(transfers).where(eq(transfers.id, transferId)).get()
	const item = t && db.select().from(items).where(eq(items.id, t.itemId)).get()
	if (!t || !item) throw new ItemsError(404, 'TRANSFER_NOT_FOUND')
	const level = itemLevels(db, ctx, [item]).get(item.id) ?? 'none'
	if (!isRecipient(ctx, t) && t.createdBy !== ctx.userId && !atLeast(level, 'manage'))
		throw new ItemsError(404, 'TRANSFER_NOT_FOUND')
	return { t, item, level }
}

/** Loads the pending transfer the caller wants to resolve with `action`, or throws. */
function loadPending(
	db: DbOrTx,
	ctx: AuthCtx,
	raw: { transferId: string },
	action: keyof TransferActions,
): Loaded {
	const { transferId } = parseInput(transferRefInput, raw)
	const found = loadTransfer(db, ctx, transferId)
	if (found.t.status !== 'pending') throw new ItemsError(409, 'TRANSFER_STATE', found.t.status)
	if (!actionsFor(ctx, found.t, found.level)[action]) throw forbidden()
	return found
}

function ownerName(db: DbOrTx, kind: Item['ownerKind'], id: string | null): string {
	return ownerRefs(db, [{ ownerKind: kind, ownerId: id }])({ ownerKind: kind, ownerId: id }).name
}

const ownerDiff = (
	from: { kind: Item['ownerKind']; id: string | null },
	to: { kind: Item['ownerKind']; id: string | null },
) => ({
	ownerKind: { from: from.kind, to: to.kind },
	ownerId: { from: from.id, to: to.id },
})

/** Manage: offers the item to a user. Returns { transferId }. */
export function startTransfer(
	db: AppDb,
	ctx: AuthCtx,
	raw: StartTransferInput,
): { transferId: string } {
	const input = parseInput(startTransferInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.itemId, 'manage')
		const checked = validateOwner(tx, input.to)
		if (!checked.ok) throw new ItemsError(422, 'OWNER_INVALID', checked.error)
		const to = input.to
		if (to.ownerKind === item.ownerKind && to.ownerId === item.ownerId)
			throw new ItemsError(422, 'TRANSFER_SAME_OWNER')
		if (to.ownerId === ctx.userId && !canChangeOwner(ctx, item))
			throw new ItemsError(403, 'TRANSFER_TO_SELF')
		const pending = tx
			.select({ id: transfers.id })
			.from(transfers)
			.where(and(eq(transfers.itemId, item.id), eq(transfers.status, 'pending')))
			.get()
		if (pending) throw new ItemsError(409, 'TRANSFER_PENDING')
		const t = tx
			.insert(transfers)
			.values({
				itemId: item.id,
				fromOwnerKind: item.ownerKind,
				fromOwnerId: item.ownerId,
				toOwnerId: to.ownerId,
				note: input.note ?? null,
				createdBy: ctx.userId,
			})
			.returning()
			.get()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.transfer_started',
			itemId: item.id,
			diff: {
				transferId: t.id,
				...ownerDiff(
					{ kind: item.ownerKind, id: item.ownerId },
					{ kind: to.ownerKind, id: to.ownerId },
				),
			},
		})
		const actorName = userName(tx, ctx.userId)
		notify(tx, {
			userIds: [to.ownerId],
			exclude: ctx.userId,
			kind: 'transfer.requested',
			itemId: item.id,
			payload: { transferId: t.id, actorName, itemName: item.name },
		})
		const owners = item.ownerId ? [item.ownerId] : []
		if (!owners.includes(ctx.userId))
			notify(tx, {
				userIds: owners,
				exclude: ctx.userId,
				kind: 'transfer.started',
				itemId: item.id,
				payload: {
					transferId: t.id,
					actorName,
					toName: ownerName(tx, to.ownerKind, to.ownerId),
				},
			})
		return { transferId: t.id }
	})
}

function resolve(tx: DbOrTx, ctx: AuthCtx, t: Transfer, status: Transfer['status']) {
	tx.update(transfers)
		.set({ status, resolvedBy: ctx.userId, resolvedAt: new Date() })
		.where(eq(transfers.id, t.id))
		.run()
}

/** Writes the new owner; false (offer withdrawn; callers throw TRANSFER_STALE once that is committed) when the owner changed since the offer. */
function complete(
	tx: DbOrTx,
	ctx: AuthCtx,
	{ t, item }: Loaded,
	status: 'accepted' | 'forced',
): boolean {
	if (item.ownerKind !== t.fromOwnerKind || item.ownerId !== t.fromOwnerId) {
		resolve(tx, ctx, t, 'cancelled')
		return false
	}
	writeVersioned(tx, item.id, item.version, { ownerKind: 'user', ownerId: t.toOwnerId })
	resolve(tx, ctx, t, status)
	recordEvent(tx, {
		actorId: ctx.userId,
		action: 'item.owner_changed',
		itemId: item.id,
		diff: {
			...ownerDiff(
				{ kind: item.ownerKind, id: item.ownerId },
				{ kind: 'user', id: t.toOwnerId },
			),
			reason: status === 'forced' ? 'transfer_forced' : 'transfer',
			transferId: t.id,
		},
	})
	if (t.createdBy)
		notify(tx, {
			userIds: [t.createdBy],
			exclude: ctx.userId,
			kind: 'transfer.accepted',
			itemId: item.id,
			payload: { transferId: t.id, actorName: userName(tx, ctx.userId) },
		})
	return true
}

const stale = () => new ItemsError(409, 'TRANSFER_STALE')

/** The new owner accepts. */
export function acceptTransfer(db: AppDb, ctx: AuthCtx, raw: { transferId: string }) {
	const ok = db.transaction((tx) =>
		complete(tx, ctx, loadPending(tx, ctx, raw, 'accept'), 'accepted'),
	)
	if (!ok) throw stale()
}

/** Admin: completes a pending transfer without the new owner's answer. */
export function forceTransfer(db: AppDb, ctx: AuthCtx, raw: { transferId: string }) {
	const ok = db.transaction((tx) => {
		const found = loadPending(tx, ctx, raw, 'force')
		if (!complete(tx, ctx, found, 'forced')) return false
		notify(tx, {
			userIds: [found.t.toOwnerId],
			exclude: ctx.userId,
			kind: 'transfer.accepted',
			itemId: found.item.id,
			payload: { transferId: found.t.id, actorName: userName(tx, ctx.userId) },
		})
		return true
	})
	if (!ok) throw stale()
}

function close(tx: DbOrTx, ctx: AuthCtx, t: Transfer, status: 'declined' | 'cancelled'): void {
	resolve(tx, ctx, t, status)
	recordEvent(tx, {
		actorId: ctx.userId,
		action: status === 'declined' ? 'item.transfer_declined' : 'item.transfer_cancelled',
		itemId: t.itemId,
		diff: {
			transferId: t.id,
			...ownerDiff(
				{ kind: t.fromOwnerKind, id: t.fromOwnerId },
				{ kind: 'user', id: t.toOwnerId },
			),
		},
	})
	const actorName = userName(tx, ctx.userId)
	if (status === 'declined' && t.createdBy)
		notify(tx, {
			userIds: [t.createdBy],
			exclude: ctx.userId,
			kind: 'transfer.declined',
			itemId: t.itemId,
			payload: { transferId: t.id, actorName },
		})
	if (status === 'cancelled')
		notify(tx, {
			userIds: [t.toOwnerId],
			exclude: ctx.userId,
			kind: 'transfer.cancelled',
			itemId: t.itemId,
			payload: { transferId: t.id, actorName },
		})
}

/** The new owner says no. */
export function declineTransfer(db: AppDb, ctx: AuthCtx, raw: { transferId: string }) {
	db.transaction((tx) => close(tx, ctx, loadPending(tx, ctx, raw, 'decline').t, 'declined'))
}

/** The starter or a manager withdraws the offer. */
export function cancelTransfer(db: AppDb, ctx: AuthCtx, raw: { transferId: string }) {
	db.transaction((tx) => close(tx, ctx, loadPending(tx, ctx, raw, 'cancel').t, 'cancelled'))
}

// --- Reads -------------------------------------------------------------------------

function toRows(db: AppDb, ctx: AuthCtx, list: Transfer[]): TransferListRow[] {
	if (list.length === 0) return []
	const linked = linkedItems(
		db,
		ctx,
		list.map((t) => t.itemId),
	)
	const owners = [
		...list.map((t) => ({ ownerKind: t.fromOwnerKind, ownerId: t.fromOwnerId })),
		...list.map((t) => ({ ownerKind: 'user' as const, ownerId: t.toOwnerId })),
	]
	const ref = ownerRefs(db, owners)
	const starters = userNames(
		db,
		list.flatMap((t) => (t.createdBy ? [t.createdBy] : [])),
	)
	return list.flatMap((t) => {
		const found = linked.get(t.itemId)
		if (!found) return []
		const row: TransferRow = {
			id: t.id,
			itemId: t.itemId,
			from: ref({ ownerKind: t.fromOwnerKind, ownerId: t.fromOwnerId }),
			to: ref({ ownerKind: 'user', ownerId: t.toOwnerId }),
			note: t.note,
			createdBy: t.createdBy
				? { id: t.createdBy, name: starters.get(t.createdBy) ?? m.history_unknown_actor() }
				: null,
			createdAt: t.createdAt,
			toMe: isRecipient(ctx, t),
			actions: actionsFor(ctx, t, found.level),
		}
		return [{ ...row, item: found.item }]
	})
}

/** The pending transfer of an item, for its managers and the new owner (else null). */
export function getItemTransfer(db: AppDb, ctx: AuthCtx, itemId: string): TransferRow | null {
	const { level } = requireItemForCtx(db, ctx, itemId, 'view')
	const t = db
		.select()
		.from(transfers)
		.where(and(eq(transfers.itemId, itemId), eq(transfers.status, 'pending')))
		.get()
	if (!t) return null
	if (!atLeast(level, 'manage') && !isRecipient(ctx, t) && t.createdBy !== ctx.userId) return null
	const [row] = toRows(db, ctx, [t])
	if (!row) return null
	const { item: _item, ...rest } = row
	return rest
}

export function getTransferOverview(db: AppDb, ctx: AuthCtx): TransferOverview {
	const toMe = eq(transfers.toOwnerId, ctx.userId)
	const list = (where: SQL) =>
		db
			.select()
			.from(transfers)
			.where(and(eq(transfers.status, 'pending'), where))
			.orderBy(asc(transfers.createdAt), asc(transfers.id))
			.all()
	return {
		incoming: toRows(db, ctx, list(toMe)),
		outgoing: toRows(db, ctx, list(eq(transfers.createdBy, ctx.userId))).filter((r) => !r.toMe),
	}
}
