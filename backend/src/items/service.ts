// Items: create, read, update, move, bulk move and tag, status, type change, owner, visibility,
// grants, delete, bulk reassignment. Independent of the request (take `db`,
// `ctx`); ./rpc.ts wraps these as procedures.
//
// Levels needed:
//   view    getItem, history
//   use     moveItem, bulkMoveItems, setItemStatus (except gone statuses, see below)
//   edit    updateItem (fields, price, attributes, tags), bulkTagItems, changeItemType, tags
//   manage  changeItemOwner, setItemVisibility, grants, deleteItem, and setting
//           or leaving a gone status (archived, given_away, sold, disposed):
//           those take the item out of everyone's lists, like a delete/transfer.
// Every write checks `version` (VERSION_CONFLICT on mismatch), bumps it,
// writes an event with a field diff and keeps items_fts in step, all in one
// transaction. Invisible items are ITEM_NOT_FOUND, exactly like missing ones.
import { and, asc, count, eq } from 'drizzle-orm'
import { diffFields, type FieldDiff } from 'shared/src/diff'
import {
	checkField,
	collectReferences,
	listOf,
	ratingsOf,
	suggestsValues,
	withRating,
} from 'shared/src/item-types/fields'
import { ITEM_TAGS_MAX, statusFitsLoan } from 'shared/src/items/constants'
import {
	type BulkMoveInput,
	bulkMoveInput,
	type BulkTagInput,
	bulkTagInput,
	type ChangeItemTypeInput,
	changeItemTypeInput,
	type ChangeOwnerInput,
	changeOwnerInput,
	type CreateItemInput,
	createItemInput,
	itemRefInput,
	type MoveItemInput,
	moveItemInput,
	principalInput,
	type ReassignItemsInput,
	reassignItemsInput,
	type RemoveGrantInput,
	type SetGrantInput,
	setGrantInput,
	type SetItemStatusInput,
	setItemStatusInput,
	type SetVisibilityInput,
	setVisibilityInput,
	type UpdateItemInput,
	updateItemInput,
} from 'shared/src/items/inputs'
import type {
	GrantRow,
	ItemDetail,
	ItemRow,
	JsonObject,
	ShortCodeTarget,
	TypeChangeResult,
} from 'shared/src/items/types'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { normalizeShortCode } from 'shared/src/short-code'
import { enqueueBlobGc } from '../attachments/gc'
import { userNames } from '../auth/names'
import {
	atLeast,
	can,
	canChangeOwner,
	canChangeStatus,
	filterAttachments,
	type LeveledItem,
	type Owner,
	requireItemForCtx,
	serializeItem,
	validateGrantPrincipal,
	validateOwner,
	visibleItemsWhere,
} from '../authz'
import { type AuthCtx, callerOf } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import {
	attachments,
	type Item,
	itemGrants,
	items,
	itemTypes,
	locations,
	roles,
	users,
} from '../db/schema'
import { ATTRIBUTE_PREFIX, recordEvent } from '../history/record'
import {
	effectiveFieldsForType,
	planItemTypeChange,
	prepareItemAttributes,
} from '../item-types/service'
import { isLent } from '../loans/out'
import { canSeeLocation, visibleLocationIds } from '../locations/visibility'
import { withdrawLoanNotices } from '../notifications/service'
import { reindexItems, removeFromIndex } from '../search/indexer'
import { ownerRefs, tagsOfItems } from '../search/query'
import { isSplit, portionsOfItems } from '../stock/portions'
import { endSplit, recordStockChange } from '../stock/service'
import { findOrCreateTags, itemTagNames, replaceItemTags, tagKey } from '../tags/core'
import { assertVersion, writeVersioned } from './access'
import { uniqueItemCode } from './codes'
import { forbidden, ItemsError, parseInput } from './errors'
import {
	containerIds,
	itemPath,
	syncDescendantLocations,
	visibleItemIds,
	visibleItemNames,
	wouldContainCycle,
} from './placement'
import { hiddenReferenceIds, restoreHiddenReferences, stripHiddenReferences } from './references'

export function fieldSuggestions(
	db: AppDb,
	ctx: AuthCtx,
	typeId: string,
): Record<string, string[]> {
	const keys = effectiveFieldsForType(db, typeId)
		.filter(suggestsValues)
		.map((f) => f.key)
	if (!keys.length) return {}
	const values = new Map(keys.map((key) => [key, new Set<string>()]))
	const rows = db
		.select({ attributes: items.attributes })
		.from(items)
		.where(and(eq(items.typeId, typeId), visibleItemsWhere(ctx)))
		.all()
	for (const { attributes } of rows) {
		for (const [key, choices] of values) {
			const raw = attributes[key]
			for (const value of listOf(raw)) {
				if (typeof value === 'string' && value.trim()) choices.add(value.trim())
			}
		}
	}
	const collator = new Intl.Collator('de')
	return Object.fromEntries(
		Array.from(values, ([key, choices]) => [key, [...choices].sort(collator.compare)]),
	)
}

// --- Helpers -----------------------------------------------------------------------

function requireType(db: DbOrTx, typeId: string, allowArchived = false) {
	const t = db.select().from(itemTypes).where(eq(itemTypes.id, typeId)).get()
	if (!t) throw new ItemsError(422, 'TYPE_NOT_FOUND')
	if (t.archivedAt && !allowArchived) throw new ItemsError(422, 'TYPE_ARCHIVED')
	return t
}

/**
 * Validates attributes against the type (prepareItemAttributes) and checks
 * that every newly referenced item is visible to the caller. References kept
 * unchanged from `previous` are not re-checked (another user may have set them).
 */
function validateAttributes(
	db: DbOrTx,
	ctx: AuthCtx,
	typeId: string,
	attributes: Record<string, unknown>,
	previous: Record<string, unknown>,
	carry: Record<string, unknown> = previous,
): Record<string, unknown> {
	const fields = effectiveFieldsForType(db, typeId)
	const errors: Record<string, string> = {}
	const merged = { ...attributes }
	// Only the signed-in user's entry is writable. Restore everyone else from
	// the versioned item, including when a client omits the entire field.
	for (const field of fields) {
		if (field.hidden || field.kind !== 'rating') continue
		const key = field.key
		const checked = checkField({ ...field, required: false }, attributes[key])
		if (!checked.ok) {
			errors[key] = checked.message
			continue
		}
		const value = checked.value
		if (typeof value === 'number' && value === carry[key]) continue
		const mine =
			typeof value === 'number'
				? { userId: ctx.userId, score: value }
				: ratingsOf(value).find((r) => r.userId === ctx.userId)
		merged[key] = withRating(carry[key], ctx.userId, mine)
	}
	if (Object.keys(errors).length)
		throw new ItemsError(422, 'ATTRIBUTES_INVALID', JSON.stringify(errors))
	const r = prepareItemAttributes(db, { typeId, attributes: merged, previous: carry })
	if (!r.ok) throw new ItemsError(422, 'ATTRIBUTES_INVALID', JSON.stringify(r.errors))
	const before = collectReferences(fields, previous).itemIds
	const fresh = collectReferences(fields, r.attributes).itemIds.filter(
		(id) => !before.includes(id),
	)
	if (fresh.length) {
		const visible = visibleItemIds(db, ctx, fresh)
		for (const f of fields) {
			if (f.kind !== 'item' || f.hidden) continue
			if (
				listOf(r.attributes[f.key]).some(
					(id) => fresh.includes(String(id)) && !visible.has(String(id)),
				)
			)
				errors[f.key] = m.items_error_reference_unknown()
		}
	}
	if (Object.keys(errors).length)
		throw new ItemsError(422, 'ATTRIBUTES_INVALID', JSON.stringify(errors))
	return r.attributes
}

/** Everyone may give items to themselves or the household; admins to anyone valid. */
function assertOwnerAllowed(ctx: AuthCtx, owner: Owner) {
	if (ctx.admin) return
	if (owner.ownerKind === 'household') return
	if (owner.ownerKind === 'user' && owner.ownerId === ctx.userId) return
	throw new ItemsError(403, 'OWNER_NOT_ALLOWED')
}

function checkedOwner(
	db: DbOrTx,
	input: { ownerKind: Owner['ownerKind']; ownerId?: string | null },
) {
	const r = validateOwner(db, input)
	if (!r.ok) throw new ItemsError(422, 'OWNER_INVALID', r.error)
	return r.value
}

type Placement = { locationId: string | null; containerItemId: string | null }

/** Where the item goes; checks container visibility and cycles, location existence. */
function resolvePlacement(
	db: DbOrTx,
	ctx: AuthCtx,
	itemId: string | null,
	input: { locationId?: string | null; containerItemId?: string | null },
	current: Placement,
): Placement {
	if (input.containerItemId) {
		const cid = input.containerItemId
		if (!visibleItemIds(db, ctx, [cid]).has(cid))
			throw new ItemsError(422, 'CONTAINER_NOT_FOUND')
		if (itemId && wouldContainCycle(db, itemId, cid))
			throw new ItemsError(409, 'CONTAINER_CYCLE')
		const c = db
			.select({ locationId: items.locationId })
			.from(items)
			.where(eq(items.id, cid))
			.get()
		return { containerItemId: cid, locationId: c?.locationId ?? null }
	}
	if (input.locationId !== undefined || input.containerItemId === null) {
		const lid = input.locationId === undefined ? current.locationId : input.locationId
		if (lid) {
			const exists = db
				.select({ id: locations.id })
				.from(locations)
				.where(eq(locations.id, lid))
				.get()
			if (!exists || !canSeeLocation(visibleLocationIds(db, ctx), lid))
				throw new ItemsError(422, 'LOCATION_NOT_FOUND')
		}
		return { containerItemId: null, locationId: lid }
	}
	return current
}

/** Diff of base fields plus "attributes.<key>" entries. */
function itemDiff(
	before: Record<string, unknown>,
	after: Record<string, unknown>,
	attrsBefore?: Record<string, unknown>,
	attrsAfter?: Record<string, unknown>,
): FieldDiff {
	const out: FieldDiff = diffFields(before, after)
	if (attrsBefore && attrsAfter)
		for (const [k, v] of Object.entries(diffFields(attrsBefore, attrsAfter)))
			out[`${ATTRIBUTE_PREFIX}${k}`] = v
	return out
}

const pick = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) =>
	Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>

// --- Create --------------------------------------------------------------------------

export function createItem(
	db: AppDb,
	ctx: AuthCtx,
	raw: CreateItemInput,
): { id: string; shortCode: string; version: number } {
	if (!can(ctx, 'items.write')) throw forbidden()
	const input = parseInput(createItemInput, raw)
	return db.transaction((tx) => {
		requireType(tx, input.typeId)
		const owner = checkedOwner(tx, input.owner ?? { ownerKind: 'user', ownerId: ctx.userId })
		assertOwnerAllowed(ctx, owner)
		const visibility = input.visibility ?? 'household'
		if (owner.ownerKind === 'household' && visibility === 'private')
			throw new ItemsError(422, 'HOUSEHOLD_PRIVATE')
		const place = resolvePlacement(tx, ctx, null, input, {
			locationId: null,
			containerItemId: null,
		})
		const attributes = validateAttributes(tx, ctx, input.typeId, input.attributes ?? {}, {})
		const tagRefs = findOrCreateTags(tx, ctx, input.tags ?? [])
		const priceCents = input.priceCents ?? null
		const shortCode = uniqueItemCode(tx)
		const row = tx
			.insert(items)
			.values({
				typeId: input.typeId,
				name: input.name,
				nameSort: normalizeSearchText(input.name),
				description: input.description ?? null,
				ownerKind: owner.ownerKind,
				ownerId: owner.ownerId,
				visibility,
				locationId: place.locationId,
				containerItemId: place.containerItemId,
				quantity: input.quantity ?? 1,
				unit: input.unit ?? null,
				minQuantity: input.minQuantity ?? null,
				status: input.status ?? 'available',
				condition: input.condition ?? null,
				acquiredFrom: input.acquiredFrom ?? null,
				acquiredOn: input.acquiredOn ?? null,
				priceCents,
				shortCode,
				attributes,
				createdBy: ctx.userId,
			})
			.returning()
			.get()
		replaceItemTags(
			tx,
			row.id,
			tagRefs.map((t) => t.id),
		)
		const snapshot = pick(row, DIFF_KEYS)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.created',
			itemId: row.id,
			diff: {
				...itemDiff({}, snapshot, {}, attributes),
				...(tagRefs.length
					? { tags: { from: null, to: tagRefs.map((t) => t.name).sort() } }
					: {}),
			},
		})
		reindexItems(tx, [row.id])
		return { id: row.id, shortCode, version: row.version }
	})
}

const DIFF_KEYS = [
	'typeId',
	'name',
	'description',
	'ownerKind',
	'ownerId',
	'visibility',
	'locationId',
	'containerItemId',
	'quantity',
	'unit',
	'minQuantity',
	'status',
	'condition',
	'acquiredFrom',
	'acquiredOn',
	'priceCents',
	'shortCode',
] as const satisfies readonly (keyof Item)[]

// --- Read ------------------------------------------------------------------------------

export function getItem(db: AppDb, ctx: AuthCtx, id: string): ItemDetail {
	const { item, level } = requireItemForCtx(db, ctx, id, 'view')
	const type = requireType(db, item.typeId, true)
	const effectiveFields = effectiveFieldsForType(db, item.typeId)
	const path = itemPath(db, ctx, item)
	const containerVisible =
		!!item.containerItemId &&
		visibleItemIds(db, ctx, [item.containerItemId]).has(item.containerItemId)
	const contentsCount =
		db
			.select({ n: count() })
			.from(items)
			.where(and(eq(items.containerItemId, item.id), visibleItemsWhere(ctx)))
			.get()?.n ?? 0
	const atts = db
		.select()
		.from(attachments)
		.where(eq(attachments.itemId, item.id))
		.orderBy(asc(attachments.sort), asc(attachments.createdAt))
		.all()

	// Names for user/item references (all keys, legacy included; items only if visible).
	const refUsers = new Set<string>()
	const refItems = new Set<string>()
	const kindOf = new Map(effectiveFields.map((f) => [f.key, f.kind]))
	for (const [k, v] of Object.entries(item.attributes ?? {})) {
		const kind = kindOf.get(k)
		if (kind === 'rating')
			for (const rating of ratingsOf(v)) if (rating.userId) refUsers.add(rating.userId)
		if (kind !== 'user' && kind !== 'item') continue
		for (const x of listOf(v))
			if (typeof x === 'string') (kind === 'user' ? refUsers : refItems).add(x)
	}
	// Ids of referenced items the caller cannot see never leave the server.
	const attrs = item.attributes ?? {}
	const stripped = stripHiddenReferences(
		effectiveFields,
		attrs,
		hiddenReferenceIds(db, ctx, effectiveFields, attrs),
	)

	const { nameSort: _ns, ...rest } = item
	const row: ItemRow = {
		...rest,
		attributes: stripped.attributes as JsonObject,
		containerItemId: containerVisible ? item.containerItemId : null,
	}
	return {
		item: serializeItem(row, level),
		type: {
			id: type.id,
			name: type.name,
			icon: type.icon,
			tracking: type.tracking,
			archived: !!type.archivedAt,
			effectiveFields,
		},
		portions: portionsOfItems(db, [item.id]).get(item.id) ?? null,
		owner: ownerRefs(db, [item])(item),
		tags: tagsOfItems(db, [item.id]).get(item.id) ?? [],
		path,
		contentsCount,
		lent: isLent(db, item.id),
		attachments: filterAttachments(atts, level),
		references: {
			users: Object.fromEntries(userNames(db, refUsers)),
			items: Object.fromEntries(visibleItemNames(db, ctx, [...refItems])),
		},
		hiddenReferences: stripped.hiddenReferences,
		permissions: {
			canUse: atLeast(level, 'use'),
			canEdit: atLeast(level, 'edit'),
			canManage: atLeast(level, 'manage'),
			canChangeOwner: canChangeOwner(ctx, item),
			canTransfer: atLeast(level, 'manage'),
		},
		grants: atLeast(level, 'manage') ? grantRows(db, item.id) : null,
	}
}

/** QR label / typed code -> the item or location (404 when invisible or unknown). */
export function resolveShortCode(db: AppDb, ctx: AuthCtx, code: string): ShortCodeTarget {
	const c = normalizeShortCode(code)
	const it = db
		.select({ id: items.id })
		.from(items)
		.where(and(eq(items.shortCode, c), visibleItemsWhere(ctx)))
		.get()
	if (it) return { kind: 'item', id: it.id }
	const loc = db
		.select({ id: locations.id })
		.from(locations)
		.where(eq(locations.shortCode, c))
		.get()
	if (loc && canSeeLocation(visibleLocationIds(db, ctx), loc.id))
		return { kind: 'location', id: loc.id }
	throw new ItemsError(404, 'SHORT_CODE_NOT_FOUND')
}

// --- Update (edit) ---------------------------------------------------------------------

const EDIT_KEYS = [
	'name',
	'description',
	'quantity',
	'unit',
	'minQuantity',
	'condition',
	'acquiredFrom',
	'acquiredOn',
	'priceCents',
] as const

export function updateItem(db: AppDb, ctx: AuthCtx, raw: UpdateItemInput): { version: number } {
	const input = parseInput(updateItemInput, raw)
	return db.transaction((tx) => {
		const found = requireItemForCtx(tx, ctx, input.id, 'edit')
		const { item } = found
		assertVersion(item, input.version)
		const next: Record<string, unknown> = {}
		for (const k of EDIT_KEYS) if (input[k] !== undefined) next[k] = input[k]
		const before = pick(item, EDIT_KEYS)
		const after = { ...before, ...next }
		const previous = item.attributes ?? {}
		let attrsAfter = previous
		if (input.attributes !== undefined) {
			// The client never saw references to items hidden from the caller; keep them.
			const fields = effectiveFieldsForType(tx, item.typeId)
			const hidden = hiddenReferenceIds(tx, ctx, fields, previous)
			const sent = restoreHiddenReferences(fields, input.attributes, previous, hidden)
			attrsAfter = validateAttributes(tx, ctx, item.typeId, sent, previous)
		}
		const diff = itemDiff(before, after, item.attributes ?? {}, attrsAfter)

		let tagChange: { from: string[]; to: string[] } | null = null
		let tagIds: string[] | null = null
		if (input.tags !== undefined) {
			const fromNames = itemTagNames(tx, item.id)
			const refs = findOrCreateTags(tx, ctx, input.tags)
			const toNames = refs.map((t) => t.name).sort()
			if (fromNames.join('\u0000') !== toNames.join('\u0000')) {
				tagChange = { from: fromNames, to: toNames }
				tagIds = refs.map((t) => t.id)
			}
		}
		const edited = Object.keys(diff).length > 0 || !!tagChange
		// The total and the minimums of a split item are set through its portions.
		if ((diff.quantity || diff.minQuantity) && isSplit(tx, item.id))
			throw new ItemsError(409, 'STOCK_SPLIT')

		const set: Partial<Item> = { ...(next as Partial<Item>), attributes: attrsAfter }
		if (next.name !== undefined) set.nameSort = normalizeSearchText(String(next.name))
		const version = writeItemChanges(tx, ctx, found, input, edited ? set : undefined)
		if (!edited) return { version }
		if (tagIds) replaceItemTags(tx, item.id, tagIds)
		if (diff.quantity || diff.minQuantity)
			recordStockChange(
				tx,
				ctx,
				{ ...item, unit: (after.unit as string | null) ?? null },
				{ quantity: item.quantity, minQuantity: item.minQuantity },
				{
					quantity: after.quantity as number,
					minQuantity: after.minQuantity as number | null,
				},
				'edited',
			)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.updated',
			itemId: item.id,
			diff: { ...diff, ...(tagChange ? { tags: tagChange } : {}) },
		})
		reindexItems(tx, [item.id])
		return { version }
	})
}

// --- Move and status (use) --------------------------------------------------------------

/** Quick actions and edits share one version check, write and set of history events. */
function writeItemChanges(
	tx: DbOrTx,
	ctx: AuthCtx,
	{ item, level }: LeveledItem,
	input: Pick<UpdateItemInput, 'status' | 'locationId' | 'containerItemId'>,
	edits?: Partial<Item>,
) {
	const current = { locationId: item.locationId, containerItemId: item.containerItemId }
	const place = resolvePlacement(tx, ctx, item.id, input, current)
	const diff = diffFields(current, place)
	const moved = Object.keys(diff).length > 0
	const status = input.status ?? item.status
	if (status !== item.status) {
		if (!canChangeStatus(level, item.status, status)) throw forbidden()
		if (
			isLent(tx, item.id) &&
			!statusFitsLoan(status, requireType(tx, item.typeId, true).tracking)
		)
			throw new ItemsError(409, 'ITEM_LENT')
	}
	if (!edits && !moved && status === item.status) return item.version
	const version = writeVersioned(tx, item.id, item.version, {
		...edits,
		...(moved ? place : {}),
		...(status !== item.status ? { status } : {}),
	})
	if (moved) {
		if (place.locationId !== item.locationId)
			syncDescendantLocations(tx, item.id, place.locationId)
		recordEvent(tx, { actorId: ctx.userId, action: 'item.moved', itemId: item.id, diff })
	}
	if (status !== item.status)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.status_changed',
			itemId: item.id,
			diff: { status: { from: item.status, to: status } },
		})
	return version
}

function quickChange(db: AppDb, ctx: AuthCtx, input: MoveItemInput | SetItemStatusInput) {
	return db.transaction((tx) => {
		const found = requireItemForCtx(tx, ctx, input.id, 'use')
		assertVersion(found.item, input.version)
		return { version: writeItemChanges(tx, ctx, found, input) }
	})
}
export function moveItem(db: AppDb, ctx: AuthCtx, raw: MoveItemInput) {
	const { id, version, locationId, containerItemId } = parseInput(moveItemInput, raw)
	return quickChange(db, ctx, { id, version, locationId, containerItemId })
}
export function setItemStatus(db: AppDb, ctx: AuthCtx, raw: SetItemStatusInput) {
	const { id, version, status } = parseInput(setItemStatusInput, raw)
	return quickChange(db, ctx, { id, version, status })
}

// --- Bulk move (use) and tags (edit) ----------------------------------------
// All or nothing: one transaction, each item checked like the single operation.

/** Errors about one item of a batch carry its id, which the caller sent anyway. */
function blaming<T>(itemId: string, run: () => T): T {
	try {
		return run()
	} catch (err) {
		if (!(err instanceof ItemsError) || err.detail) throw err
		if (err.code === 'LOCATION_NOT_FOUND' || err.code === 'CONTAINER_NOT_FOUND') throw err
		throw new ItemsError(err.status as 403 | 404 | 409 | 422, err.code, itemId)
	}
}

/** The items by id (repeats collapse), each at `min` and at the version sent. */
function loadBatch(
	tx: DbOrTx,
	ctx: AuthCtx,
	refs: readonly { id: string; version: number }[],
	min: 'use' | 'edit',
): Map<string, LeveledItem> {
	const batch = new Map<string, LeveledItem>()
	for (const { id, version } of refs)
		blaming(id, () => {
			const found = requireItemForCtx(tx, ctx, id, min)
			assertVersion(found.item, version)
			batch.set(id, found)
		})
	return batch
}

/**
 * Moves the items to one target. A selected item inside another selected one
 * stays in it and travels along. Returns how many ended up somewhere new.
 */
export function bulkMoveItems(db: AppDb, ctx: AuthCtx, raw: BulkMoveInput): { count: number } {
	const { items: refs, locationId, containerItemId } = parseInput(bulkMoveInput, raw)
	return db.transaction((tx) => {
		const batch = loadBatch(tx, ctx, refs, 'use')
		const around = new Map([...batch.keys()].map((id) => [id, containerIds(tx, id)]))
		const moved = new Set<string>()
		for (const [id, found] of batch) {
			if (around.get(id)?.some((c) => batch.has(c))) continue
			const version = blaming(id, () =>
				writeItemChanges(tx, ctx, found, { locationId, containerItemId }),
			)
			if (version !== found.item.version) moved.add(id)
		}
		const count = [...around].filter(
			([id, containers]) => moved.has(id) || containers.some((c) => moved.has(c)),
		).length
		return { count }
	})
}

/**
 * Adds and removes tags (matched regardless of case) and keeps the others.
 * Returns how many items changed.
 */
export function bulkTagItems(db: AppDb, ctx: AuthCtx, raw: BulkTagInput): { count: number } {
	const input = parseInput(bulkTagInput, raw)
	return db.transaction((tx) => {
		const batch = loadBatch(tx, ctx, input.items, 'edit')
		const added = findOrCreateTags(tx, ctx, input.add)
		const removed = new Set(input.remove.map(tagKey))
		const current = tagsOfItems(tx, [...batch.keys()])
		const changed: string[] = []
		for (const [id, found] of batch) {
			const before = current.get(id) ?? []
			const after = before.filter((t) => !removed.has(tagKey(t.name)))
			const keys = new Set(after.map((t) => tagKey(t.name)))
			after.push(...added.filter((t) => !keys.has(tagKey(t.name))))
			const ids = new Set(after.map((t) => t.id))
			if (ids.size === before.length && before.every((t) => ids.has(t.id))) continue
			if (after.length > ITEM_TAGS_MAX) throw new ItemsError(422, 'ITEM_TAG_LIMIT', id)
			blaming(id, () => writeItemChanges(tx, ctx, found, {}, {}))
			replaceItemTags(tx, id, [...ids])
			recordEvent(tx, {
				actorId: ctx.userId,
				action: 'item.updated',
				itemId: id,
				diff: {
					tags: {
						from: before.map((t) => t.name).sort(),
						to: after.map((t) => t.name).sort(),
					},
				},
			})
			changed.push(id)
		}
		reindexItems(tx, changed)
		return { count: changed.length }
	})
}

// --- Type change (edit) -----------------------------------------------------------------

/**
 * Without `confirm`: the preview (planItemTypeChange) and nothing is written.
 * With `confirm`: the planned attributes, plus any values in `attributes`, are
 * validated against the new type and saved.
 */
export function changeItemType(
	db: AppDb,
	ctx: AuthCtx,
	raw: ChangeItemTypeInput,
): TypeChangeResult {
	const input = parseInput(changeItemTypeInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'edit')
		assertVersion(item, input.version)
		const type = requireType(tx, input.typeId)
		if (input.typeId === item.typeId) return { status: 'saved', version: item.version }
		const old = item.attributes ?? {}
		const plan = planItemTypeChange(tx, { attributes: old, toTypeId: input.typeId })
		if (!input.confirm) {
			const { attributes, ...summary } = plan
			const fields = effectiveFieldsForType(tx, input.typeId)
			const shown = stripHiddenReferences(
				fields,
				attributes,
				hiddenReferenceIds(tx, ctx, fields, attributes),
			).attributes
			return { status: 'preview', plan: summary, attributes: shown as JsonObject }
		}
		const merged = { ...plan.attributes, ...(input.attributes ?? {}) }
		const attributes = validateAttributes(tx, ctx, input.typeId, merged, old, plan.attributes)
		// Only stock types have a minimum. The quantity stays: loans and the ledger refer to it.
		const minQuantity = type.tracking === 'stock' ? item.minQuantity : null
		const version = writeVersioned(tx, item.id, item.version, {
			typeId: input.typeId,
			attributes,
			minQuantity,
		})
		if (type.tracking !== 'stock') endSplit(tx, ctx.userId, item.id)
		const { quantity } = item
		recordStockChange(
			tx,
			ctx,
			item,
			{ quantity, minQuantity: item.minQuantity },
			{ quantity, minQuantity },
			'edited',
		)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.type_changed',
			itemId: item.id,
			diff: {
				...itemDiff(
					{ typeId: item.typeId, minQuantity: item.minQuantity },
					{ typeId: input.typeId, minQuantity },
					old,
					attributes,
				),
				removed: plan.removed,
			},
		})
		reindexItems(tx, [item.id])
		return { status: 'saved', version }
	})
}

// --- Owner, visibility (manage) -------------------------------------------------------

/**
 * Only an admin or the item's direct user owner may change the owner
 * (`canChangeOwner`): `manage` from a grant is not enough.
 * The owner may give it to the household. An admin may assign it to
 * any active non-guest user. Becoming household-owned makes the
 * item household-visible (it cannot be private).
 */
export function changeItemOwner(
	db: AppDb,
	ctx: AuthCtx,
	raw: ChangeOwnerInput,
): { version: number; visibility: Item['visibility'] } {
	const input = parseInput(changeOwnerInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'manage')
		if (!canChangeOwner(ctx, item)) throw forbidden()
		assertVersion(item, input.version)
		const owner = checkedOwner(tx, input.owner)
		assertOwnerAllowed(ctx, owner)
		const visibility = owner.ownerKind === 'household' ? 'household' : item.visibility
		const before = {
			ownerKind: item.ownerKind,
			ownerId: item.ownerId,
			visibility: item.visibility,
		}
		const after = { ...owner, visibility }
		const diff = diffFields(before, after)
		if (Object.keys(diff).length === 0) return { version: item.version, visibility }
		const version = writeVersioned(tx, item.id, item.version, after)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.owner_changed',
			itemId: item.id,
			diff,
		})
		return { version, visibility }
	})
}

export function setItemVisibility(
	db: AppDb,
	ctx: AuthCtx,
	raw: SetVisibilityInput,
): { version: number } {
	const input = parseInput(setVisibilityInput, raw)
	return db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'manage')
		assertVersion(item, input.version)
		if (item.ownerKind === 'household' && input.visibility === 'private')
			throw new ItemsError(422, 'HOUSEHOLD_PRIVATE')
		if (item.visibility === input.visibility) return { version: item.version }
		const version = writeVersioned(tx, item.id, item.version, { visibility: input.visibility })
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.visibility_changed',
			itemId: item.id,
			diff: { visibility: { from: item.visibility, to: input.visibility } },
		})
		return { version }
	})
}

// --- Grants (manage) ---------------------------------------------------------------------

const grantKey = (g: RemoveGrantInput) =>
	and(eq(itemGrants.itemId, g.itemId), eq(itemGrants.principalId, g.principalId))

function grantRows(db: DbOrTx, itemId: string): GrantRow[] {
	return db
		.select({
			principalId: itemGrants.principalId,
			level: itemGrants.level,
			name: users.displayName,
			role: roles,
		})
		.from(itemGrants)
		.leftJoin(users, eq(users.id, itemGrants.principalId))
		.leftJoin(roles, eq(roles.id, users.role))
		.where(eq(itemGrants.itemId, itemId))
		.all()
		.map(({ role, name, ...grant }) => ({
			...grant,
			name: name ?? m.items_owner_unknown(),
			roleName: role?.name ?? null,
			canEdit: !!role && can(callerOf(role), 'items.write'),
		}))
		.sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

/** Adds or changes a grant. At most `use` for users whose role can't edit items (`levelCeiling`). */
export function setItemGrant(db: AppDb, ctx: AuthCtx, raw: SetGrantInput): GrantRow[] {
	const input = parseInput(setGrantInput, raw)
	return db.transaction((tx) => {
		requireItemForCtx(tx, ctx, input.itemId, 'manage')
		const r = validateGrantPrincipal(tx, input)
		if (!r.ok) throw new ItemsError(422, 'GRANT_INVALID', r.error)
		if (!atLeast('use', input.level)) {
			const u = tx
				.select({ role: roles })
				.from(users)
				.innerJoin(roles, eq(roles.id, users.role))
				.where(eq(users.id, input.principalId))
				.get()
			if (u && !can(callerOf(u.role), 'items.write'))
				throw new ItemsError(422, 'GRANT_ABOVE_CEILING')
		}
		const key = grantKey(input)
		const prev = tx.select({ level: itemGrants.level }).from(itemGrants).where(key).get()
		if (prev?.level === input.level) return grantRows(tx, input.itemId)
		if (prev) tx.update(itemGrants).set({ level: input.level }).where(key).run()
		else tx.insert(itemGrants).values(input).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.grant_set',
			itemId: input.itemId,
			diff: {
				principalId: input.principalId,
				level: { from: prev?.level ?? null, to: input.level },
			},
		})
		return grantRows(tx, input.itemId)
	})
}

export function removeItemGrant(db: AppDb, ctx: AuthCtx, raw: RemoveGrantInput): GrantRow[] {
	const input = parseInput(principalInput, raw)
	return db.transaction((tx) => {
		requireItemForCtx(tx, ctx, input.itemId, 'manage')
		const key = grantKey(input)
		const prev = tx.select({ level: itemGrants.level }).from(itemGrants).where(key).get()
		if (!prev) return grantRows(tx, input.itemId)
		tx.delete(itemGrants).where(key).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.grant_removed',
			itemId: input.itemId,
			diff: {
				principalId: input.principalId,
				level: { from: prev.level, to: null },
			},
		})
		return grantRows(tx, input.itemId)
	})
}

// --- Delete (manage) ----------------------------------------------------------------------

/**
 * Deletes the item (grants, tags and attachment rows cascade; events stay).
 * Items inside it stay where the container was, outside any container.
 * ITEM_LENT while it is out: its loan would vanish with it.
 */
export function deleteItem(db: AppDb, ctx: AuthCtx, raw: { id: string; version: number }) {
	const input = parseInput(itemRefInput, raw)
	db.transaction((tx) => {
		const { item } = requireItemForCtx(tx, ctx, input.id, 'manage')
		assertVersion(item, input.version)
		if (isLent(tx, item.id)) throw new ItemsError(409, 'ITEM_LENT')
		const inside = tx
			.select({ id: items.id, version: items.version })
			.from(items)
			.where(eq(items.containerItemId, item.id))
			.all()
		for (const c of inside) {
			writeVersioned(tx, c.id, c.version, { containerItemId: null })
			recordEvent(tx, {
				actorId: ctx.userId,
				action: 'item.moved',
				itemId: c.id,
				diff: { containerItemId: { from: item.id, to: null }, reason: 'container_deleted' },
			})
		}
		// Attachment rows cascade; their files are garbage-collected by the attachments job.
		const shas = tx
			.select({ sha: attachments.sha256 })
			.from(attachments)
			.where(eq(attachments.itemId, item.id))
			.all()
			.map((r) => r.sha)
		tx.delete(items).where(eq(items.id, item.id)).run()
		// Its finished loans are gone with it.
		withdrawLoanNotices(tx, item.id)
		enqueueBlobGc(tx, shas)
		removeFromIndex(tx, [item.id])
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item.deleted',
			itemId: item.id,
			diff: pick(item, ['name', 'shortCode', 'typeId', 'ownerKind', 'ownerId']),
		})
	})
}

// --- Bulk reassignment (admin) ----------------------------------------------

/** Gives every item owned by `fromUserId` to the household or another user. */
export function reassignUserItems(
	db: AppDb,
	ctx: AuthCtx,
	raw: ReassignItemsInput,
): { count: number } {
	if (!ctx.admin) throw forbidden()
	const input = parseInput(reassignItemsInput, raw)
	return db.transaction((tx) => {
		const from = tx
			.select({ id: users.id })
			.from(users)
			.where(eq(users.id, input.fromUserId))
			.get()
		if (!from) throw new ItemsError(422, 'OWNER_INVALID', 'USER_NOT_FOUND')
		const owner = checkedOwner(tx, input.to)
		if (owner.ownerKind === 'user' && owner.ownerId === input.fromUserId)
			throw new ItemsError(422, 'OWNER_INVALID', 'SAME_USER')
		const owned = tx
			.select()
			.from(items)
			.where(and(eq(items.ownerKind, 'user'), eq(items.ownerId, input.fromUserId)))
			.all()
		for (const it of owned) {
			const visibility = owner.ownerKind === 'household' ? 'household' : it.visibility
			const after = { ...owner, visibility }
			writeVersioned(tx, it.id, it.version, after)
			recordEvent(tx, {
				actorId: ctx.userId,
				action: 'item.owner_changed',
				itemId: it.id,
				diff: {
					...diffFields(
						{ ownerKind: it.ownerKind, ownerId: it.ownerId, visibility: it.visibility },
						after,
					),
					reason: 'reassign',
				},
			})
		}
		return { count: owned.length }
	})
}
