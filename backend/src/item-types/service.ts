// Item-type logic, independent of the request (takes `db`).
// Procedures in ./rpc.ts wrap these with auth and input validation.
//
// Permissions:
//  - read: every signed-in user (they display shared items)
//  - create: the right `types` at `own` or `all`
//  - update / archive / delete: `all` always; `own` only for a type they
//    created and only while no "other user's items" use it. An item of the type
//    or any subtype counts as another user's unless it was created by the caller
//    AND is owned by them or the household. Items
//    whose creator was deleted (created_by NULL) count as other users' items.
//  - `none` changes nothing.

import { type ArkErrors, type } from 'arktype'
import { and, asc, count, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { diffFields } from 'shared/src/diff'
import {
	type FieldDefinition,
	listOf,
	parseStoredFields,
	prepareAttributes,
} from 'shared/src/item-types/fields'
import { isBuiltinTypeIcon, uploadedTypeIconKind } from 'shared/src/item-types/icons'
import {
	type MigrationPlan,
	planAttributes,
	planNeedsConfirmation,
} from 'shared/src/item-types/migrate'
import {
	ancestorIds,
	buildTree,
	type EffectiveField,
	indexTypes,
	resolveFields,
	subtreeIds,
	subtreeTotals,
	type TreeNode,
	typeAndDescendantIds,
	validateTypeTree,
	wouldCreateCycle,
} from 'shared/src/item-types/tree'
import {
	type CreateItemTypeInput,
	createItemTypeInput,
	type TrackingMode,
	type UpdateItemTypeInput,
	updateItemTypeInput,
} from 'shared/src/item-types/type-input'
import { m } from 'shared/src/paraglide/messages'
import { userNames } from '../auth/names'
import { can } from '../authz/actions'
import type { AuthCtx } from '../authz/ctx'
import type { AppDb, DbOrTx } from '../db/client'
import { builtinTypes, items, itemTypes, typeIcons, users } from '../db/schema'
import { recordEvent } from '../history/record'
import { HttpError } from '../http/errors'
import { reindexItemsOfTypes } from '../search/indexer'
import { endSplitsOfType } from '../stock/service'

type ItemTypeErrorCode =
	| 'NOT_FOUND'
	| 'FORBIDDEN'
	| 'NOT_CREATOR'
	| 'IN_USE_BY_OTHERS'
	| 'HAS_ITEMS'
	| 'HAS_CHILDREN'
	| 'BUILTIN_FIELD'
	| 'KEY_COLLISION'
	| 'CYCLE'
	| 'PARENT_NOT_FOUND'
	| 'INVALID_ICON'
	| 'ICON_UNAVAILABLE'
	| 'ICON_FILE_INVALID'
	| 'ICON_FILE_TOO_LARGE'
	| 'INVALID'

/**
 * Errors carry a code as the message ("KEY_COLLISION:voltage" with a detail),
 * which reaches the client as the error code (shared/src/rpc.ts); the UI maps it to German text.
 */
export class ItemTypeError extends HttpError {
	constructor(
		status: 403 | 404 | 409 | 413 | 415 | 422,
		public readonly code: ItemTypeErrorCode,
		public readonly detail?: string,
	) {
		super(status, detail ? `${code}:${detail}` : code)
		this.name = 'ItemTypeError'
	}
}

export type TypeRecord = {
	id: string
	parentId: string | null
	name: string
	icon: string | null
	tracking: TrackingMode
	fields: FieldDefinition[]
	createdBy: string | null
	createdAt: Date
	updatedAt: Date
	archivedAt: Date | null
}

export function loadTypes(db: DbOrTx): TypeRecord[] {
	return db
		.select()
		.from(itemTypes)
		.orderBy(asc(itemTypes.name))
		.all()
		.map((r) => ({ ...r, fields: parseStoredFields(r.fields) }))
}

function findType(types: TypeRecord[], id: string): TypeRecord {
	const t = types.find((x) => x.id === id)
	if (!t) throw new ItemTypeError(404, 'NOT_FOUND')
	return t
}

/** Effective (inherited + own) fields of a type; hidden fields included. */
export function effectiveFieldsForType(db: DbOrTx, typeId: string): EffectiveField[] {
	const types = loadTypes(db)
	findType(types, typeId)
	return resolveFields(indexTypes(types), typeId)
}

// --- Permissions -------------------------------------------------------------------

/** Items that block a schema change with the right `own`: not created by them, or owned by someone else. */
const blockingItemsFor = (userId: string) =>
	or(
		isNull(items.createdBy),
		ne(items.createdBy, userId),
		and(eq(items.ownerKind, 'user'), ne(items.ownerId, userId)),
	)

type EditBlock = 'no_right' | 'not_creator' | 'in_use_by_others'

function editBlock(db: DbOrTx, ctx: AuthCtx, types: TypeRecord[], t: TypeRecord): EditBlock | null {
	if (ctx.rights.types === 'all') return null
	if (ctx.rights.types === 'none') return 'no_right'
	if (t.createdBy !== ctx.userId) return 'not_creator'
	const ids = typeAndDescendantIds(types, t.id)
	const blocked = db
		.select({ id: items.id })
		.from(items)
		.where(and(inArray(items.typeId, ids), blockingItemsFor(ctx.userId)))
		.limit(1)
		.get()
	return blocked ? 'in_use_by_others' : null
}

function assertCanEdit(db: DbOrTx, ctx: AuthCtx, types: TypeRecord[], t: TypeRecord) {
	const block = editBlock(db, ctx, types, t)
	if (block === 'no_right') throw new ItemTypeError(403, 'FORBIDDEN')
	if (block === 'not_creator') throw new ItemTypeError(403, 'NOT_CREATOR')
	if (block === 'in_use_by_others') throw new ItemTypeError(403, 'IN_USE_BY_OTHERS')
}

function loadEditable(db: DbOrTx, ctx: AuthCtx, id: string) {
	const types = loadTypes(db)
	const t = findType(types, id)
	assertCanEdit(db, ctx, types, t)
	return { types, t }
}

export function assertMayCreate(ctx: AuthCtx) {
	if (!can(ctx, 'types.create')) throw new ItemTypeError(403, 'FORBIDDEN')
}

// --- Reads -------------------------------------------------------------------------

export type ItemTypeSummary = {
	id: string
	parentId: string | null
	name: string
	icon: string | null
	tracking: TrackingMode
	archivedAt: Date | null
	createdBy: string | null
	builtinFieldKeys: string[]
	/** Own active fields. */
	fieldCount: number
	/** Whether this type has an active ISBN field, including inherited fields. */
	hasIsbn: boolean
	/** Items of exactly this type; only for admins (null otherwise). */
	itemCount: number | null
	canEdit: boolean
}

function directItemCounts(db: AppDb): Map<string, number> {
	const rows = db
		.select({ typeId: items.typeId, n: count() })
		.from(items)
		.groupBy(items.typeId)
		.all()
	return new Map(rows.map((r) => [r.typeId, r.n]))
}

function blockingCountsByType(db: AppDb, userId: string): Map<string, number> {
	const rows = db
		.select({ typeId: items.typeId, n: count() })
		.from(items)
		.where(blockingItemsFor(userId))
		.groupBy(items.typeId)
		.all()
	return new Map(rows.map((r) => [r.typeId, r.n]))
}

/** Field keys that come from a built-in template, per type id (see ./builtin.ts). */
function builtinFieldKeys(db: DbOrTx): Map<string, string[]> {
	const out = new Map<string, string[]>()
	for (const { typeId, base } of db.select().from(builtinTypes).all()) {
		const { fields } = (base ?? {}) as { fields?: unknown }
		if (typeId)
			out.set(
				typeId,
				parseStoredFields(fields).map((f) => f.key),
			)
	}
	return out
}

const isActiveIsbn = (f: FieldDefinition) => !f.hidden && f.kind === 'isbn'

function summary(
	t: TypeRecord,
	hasIsbn: boolean,
	builtin: ReadonlyMap<string, string[]>,
	itemCount: number | null,
	canEdit: boolean,
): ItemTypeSummary {
	return {
		id: t.id,
		parentId: t.parentId,
		name: t.name,
		icon: t.icon,
		tracking: t.tracking,
		archivedAt: t.archivedAt,
		createdBy: t.createdBy,
		builtinFieldKeys: builtin.get(t.id) ?? [],
		fieldCount: t.fields.filter((f) => !f.hidden).length,
		hasIsbn,
		itemCount,
		canEdit,
	}
}

/** All types as a tree (archived ones included unless `includeArchived` is false). */
export function listItemTypes(
	db: AppDb,
	ctx: AuthCtx,
	opts: { includeArchived?: boolean } = {},
): TreeNode<ItemTypeSummary>[] {
	const types = loadTypes(db)
	const counts = ctx.admin ? directItemCounts(db) : null
	const blocking =
		ctx.rights.types === 'own'
			? subtreeTotals(types, blockingCountsByType(db, ctx.userId))
			: null
	const builtin = builtinFieldKeys(db)
	// Include archived parents in inheritance even when omitted from the result.
	const isbn = subtreeIds(
		types,
		types.filter((t) => t.fields.some(isActiveIsbn)).map((t) => t.id),
	)
	let list = types.map((t) => {
		const canEdit =
			ctx.rights.types === 'all' ||
			(blocking !== null && t.createdBy === ctx.userId && blocking.get(t.id) === 0)
		return summary(t, isbn.has(t.id), builtin, counts ? (counts.get(t.id) ?? 0) : null, canEdit)
	})
	if (opts.includeArchived === false) list = list.filter((t) => !t.archivedAt)
	return buildTree(list)
}

export type ItemTypeDetail = ItemTypeSummary & {
	/** The type's own fields (hidden ones included), in order. */
	fields: FieldDefinition[]
	/** Inherited + own fields (hidden ones included). Use activeFields() for forms. */
	effectiveFields: EffectiveField[]
	ancestors: { id: string; name: string }[]
	childIds: string[]
	editBlock: EditBlock | null
	createdAt: Date
	updatedAt: Date
}

export function getItemType(db: AppDb, ctx: AuthCtx, id: string): ItemTypeDetail {
	const types = loadTypes(db)
	const t = findType(types, id)
	const itemCount = ctx.admin
		? (db.select({ n: count() }).from(items).where(eq(items.typeId, id)).get()?.n ?? 0)
		: null
	const block = editBlock(db, ctx, types, t)
	const byId = indexTypes(types)
	const effectiveFields = resolveFields(byId, id)
	return {
		...summary(
			t,
			effectiveFields.some(isActiveIsbn),
			builtinFieldKeys(db),
			itemCount,
			block === null,
		),
		editBlock: block,
		fields: t.fields,
		effectiveFields,
		ancestors: ancestorIds(byId, id).map((aid) => ({
			id: aid,
			name: byId.get(aid)!.name,
		})),
		childIds: types.filter((x) => x.parentId === id).map((x) => x.id),
		createdAt: t.createdAt,
		updatedAt: t.updatedAt,
	}
}

/**
 * Active users for the `user` field picker: id and display name only. The detail
 * page names referenced users itself (ItemDetail.references.users).
 */
export function listActiveUsers(db: AppDb, ctx: AuthCtx): { id: string; displayName: string }[] {
	if (!can(ctx, 'people')) throw new ItemTypeError(403, 'FORBIDDEN')
	return db
		.select({ id: users.id, displayName: users.displayName })
		.from(users)
		.where(isNull(users.disabledAt))
		.orderBy(asc(users.displayName))
		.all()
}

// --- Writes ------------------------------------------------------------------------

function parseOrThrow<T>(schema: (data: unknown) => T | ArkErrors, input: unknown): T {
	const r = schema(input)
	if (r instanceof type.errors) throw new ItemTypeError(422, 'INVALID', r.issues[0]?.message)
	return r
}

function assertTreeValid(types: TypeRecord[]) {
	const problem = validateTypeTree(types)[0]
	if (!problem) return
	if (problem.code === 'cycle') throw new ItemTypeError(409, 'CYCLE')
	throw new ItemTypeError(409, 'KEY_COLLISION', problem.key)
}

function assertParent(types: TypeRecord[], parentId: string | null) {
	if (parentId && !types.some((t) => t.id === parentId))
		throw new ItemTypeError(422, 'PARENT_NOT_FOUND')
}

function cachedIcon(db: DbOrTx, name: string) {
	return db.select().from(typeIcons).where(eq(typeIcons.name, name)).get()
}

/** What /api/v1/type-icons/:name serves: the uploaded image, or a Tabler icon as an SVG symbol. */
export function typeIconFile(db: AppDb, name: string) {
	const icon = cachedIcon(db, name)
	if (!icon) throw new ItemTypeError(404, 'NOT_FOUND')
	if (icon.image) return { mime: 'image/webp', body: new Uint8Array(icon.image) }
	const body = `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="icon" viewBox="0 0 24 24">${icon.paths.join('')}</symbol></svg>`
	return { mime: 'image/svg+xml', body }
}

// Fetch only on an authorized write, outside the SQLite transaction. Never proxy
// arbitrary SVG markup. Retain just the path syntax used by Tabler's outline set.
async function downloadIcon(name: string) {
	if (uploadedTypeIconKind(name)) throw new ItemTypeError(422, 'INVALID_ICON')
	try {
		const response = await fetch(
			`https://cdn.jsdelivr.net/npm/@tabler/icons@3.57.0/icons/outline/${name}.svg`,
			{ redirect: 'error', signal: AbortSignal.timeout(6000) },
		)
		if (response.status === 404) throw new ItemTypeError(422, 'INVALID_ICON')
		if (!response.ok || !response.body) throw new Error()
		const chunks: Uint8Array[] = []
		let size = 0
		for await (const chunk of response.body) {
			size += chunk.length
			if (size > 32768) throw new Error()
			chunks.push(chunk)
		}
		const svg = Buffer.concat(chunks).toString()
		const paths = svg.match(
			/<path d="[a-zA-Z0-9 .,-]+"(?: fill="currentColor"(?: stroke="none")?| opacity="\.5")? \/>/g,
		)
		if (!paths?.length) throw new Error()
		return { name, paths }
	} catch (error) {
		if (error instanceof ItemTypeError) throw error
		throw new ItemTypeError(422, 'ICON_UNAVAILABLE')
	}
}

function needsDownload(db: AppDb, name: string | null): name is string {
	return !!name && !isBuiltinTypeIcon(name) && !cachedIcon(db, name)
}

/** Caches a Tabler icon, so the editor can show it before the type is saved. */
export async function loadTypeIcon(db: AppDb, ctx: AuthCtx, name: string) {
	assertMayCreate(ctx)
	if (!needsDownload(db, name)) return
	const icon = await downloadIcon(name)
	db.insert(typeIcons).values(icon).onConflictDoNothing().run()
}

export async function createItemType(
	db: AppDb,
	ctx: AuthCtx,
	raw: CreateItemTypeInput,
): Promise<{ id: string }> {
	assertMayCreate(ctx)
	const input = parseOrThrow(createItemTypeInput, raw)
	const icon = needsDownload(db, input.icon) ? await downloadIcon(input.icon) : null
	return db.transaction((tx) => {
		const types = loadTypes(tx)
		assertParent(types, input.parentId)
		const id = Bun.randomUUIDv7()
		const now = new Date()
		assertTreeValid([
			...types,
			{
				...input,
				id,
				createdBy: ctx.userId,
				createdAt: now,
				updatedAt: now,
				archivedAt: null,
			},
		])
		if (icon) tx.insert(typeIcons).values(icon).onConflictDoNothing().run()
		tx.insert(itemTypes)
			.values({
				id,
				name: input.name,
				icon: input.icon,
				tracking: input.tracking,
				parentId: input.parentId,
				fields: input.fields,
				createdBy: ctx.userId,
			})
			.run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item_type.created',
			diff: {
				typeId: id,
				name: input.name,
				parentId: input.parentId,
				tracking: input.tracking,
				fields: input.fields,
			},
		})
		return { id }
	})
}

export type MigrationPreview = {
	/** Items whose stored attributes would change. */
	affectedItems: number
	/** Per field key: how many items lose the value, how many get it converted. */
	byKey: { key: string; label: string; removed: number; converted: number }[]
}

type PlannedUpdate = {
	type: TypeRecord
	next: TypeRecord
	preview: MigrationPreview
	changes: { id: string; before: Record<string, unknown>; plan: MigrationPlan }[]
}

/**
 * Applies the update in memory: drops the fields in `deleteFields`, keeps other
 * missing fields as hidden, checks the tree, and plans the attribute migration of every item of the type and its
 * subtypes (their effective fields change with it).
 */
function planUpdate(db: DbOrTx, ctx: AuthCtx, input: UpdateItemTypeInput): PlannedUpdate {
	const { types, t: type } = loadEditable(db, ctx, input.id)
	assertParent(types, input.parentId)
	if (wouldCreateCycle(types, type.id, input.parentId)) throw new ItemTypeError(409, 'CYCLE')

	// A missing field is hidden unless its deletion was asked for: the client's list may be outdated.
	const newKeys = new Set(input.fields.map((f) => f.key))
	const requested = new Set(input.deleteFields)
	const deleted = type.fields.filter((f) => requested.has(f.key) && !newKeys.has(f.key))
	if (deleted.length) {
		// The template update relies on its fields staying in the type.
		const builtin = new Set(builtinFieldKeys(db).get(type.id))
		if (deleted.some((f) => builtin.has(f.key))) throw new ItemTypeError(409, 'BUILTIN_FIELD')
	}
	const deletedKeys = new Set(deleted.map((f) => f.key))
	const fields = [
		...input.fields,
		...type.fields
			.filter((f) => !newKeys.has(f.key) && !deletedKeys.has(f.key))
			.map((f) => ({ ...f, hidden: true })),
	]
	const next: TypeRecord = {
		...type,
		name: input.name,
		icon: input.icon,
		tracking: input.tracking,
		parentId: input.parentId,
		fields,
	}
	const nextTypes = types.map((t) => (t.id === type.id ? next : t))
	assertTreeValid(nextTypes)

	const affectedTypeIds = typeAndDescendantIds(nextTypes, type.id)
	const byId = indexTypes(nextTypes)
	const effective = new Map(affectedTypeIds.map((id) => [id, resolveFields(byId, id)]))
	const rows = db
		.select({ id: items.id, typeId: items.typeId, attributes: items.attributes })
		.from(items)
		.where(inArray(items.typeId, affectedTypeIds))
		.all()

	const labels = new Map(deleted.map((f) => [f.key, f.label]))
	for (const list of effective.values()) for (const f of list) labels.set(f.key, f.label)
	const byKey = new Map<string, { removed: number; converted: number }>()
	const changes: PlannedUpdate['changes'] = []
	for (const row of rows) {
		const before = (row.attributes ?? {}) as Record<string, unknown>
		const plan = planAttributes(effective.get(row.typeId) ?? [], before)
		// Without a definition the values count as legacy; deletion drops them.
		const dropped = plan.legacy.filter((k) => deletedKeys.has(k))
		for (const k of dropped) delete plan.attributes[k]
		plan.removed.push(...dropped)
		if (!planNeedsConfirmation(plan)) continue
		changes.push({ id: row.id, before, plan })
		for (const k of plan.removed) {
			const e = byKey.get(k) ?? { removed: 0, converted: 0 }
			e.removed++
			byKey.set(k, e)
		}
		for (const k of plan.converted) {
			const e = byKey.get(k) ?? { removed: 0, converted: 0 }
			e.converted++
			byKey.set(k, e)
		}
	}
	return {
		type,
		next,
		changes,
		preview: {
			affectedItems: changes.length,
			byKey: [...byKey.entries()].map(([key, v]) => ({
				key,
				label: labels.get(key) ?? key,
				...v,
			})),
		},
	}
}

export type UpdateResult =
	{ status: 'saved'; migratedItems: number } | { status: 'confirm'; preview: MigrationPreview }

/**
 * Saves a type. If stored values would be removed or converted, nothing is
 * written and the preview is returned, unless `confirmAffected` equals the
 * current number of affected items; then the type and all item migrations are
 * written in one transaction, with an `item.attributes_migrated` event per item.
 */
export async function updateItemType(
	db: AppDb,
	ctx: AuthCtx,
	raw: UpdateItemTypeInput,
): Promise<UpdateResult> {
	const input = parseOrThrow(updateItemTypeInput, raw)
	let icon = null
	if (needsDownload(db, input.icon)) {
		loadEditable(db, ctx, input.id)
		icon = await downloadIcon(input.icon)
	}
	return db.transaction((tx) => {
		const { type, next, changes, preview } = planUpdate(tx, ctx, input)
		if (changes.length > 0 && input.confirmAffected !== changes.length)
			return { status: 'confirm', preview }

		if (icon) tx.insert(typeIcons).values(icon).onConflictDoNothing().run()
		tx.update(itemTypes)
			.set({
				name: next.name,
				icon: next.icon,
				tracking: next.tracking,
				parentId: next.parentId,
				fields: next.fields,
			})
			.where(eq(itemTypes.id, type.id))
			.run()
		saveMigrations(
			tx,
			ctx.userId,
			type.id,
			changes.map(({ id, before, plan }) => ({
				id,
				before,
				after: plan.attributes,
				converted: plan.converted,
				removed: plan.removed,
			})),
		)
		if (next.tracking !== 'stock') endSplitsOfType(tx, ctx.userId, type.id)
		const meta = diffFields(
			{ name: type.name, icon: type.icon, tracking: type.tracking, parentId: type.parentId },
			{ name: next.name, icon: next.icon, tracking: next.tracking, parentId: next.parentId },
		)
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item_type.updated',
			diff: {
				typeId: type.id,
				changes: meta,
				fields: fieldChanges(type.fields, next.fields),
				migratedItems: changes.length,
			},
		})
		return { status: 'saved', migratedItems: changes.length }
	})
}

export type ItemMigration = {
	id: string
	before: Record<string, unknown>
	after: Record<string, unknown>
	converted: string[]
	removed: string[]
}

/**
 * Writes the migrated attributes of the items of a changed type (already saved), each with a version bump and event,
 * and reindexes all items of the type and its subtypes: labels may have changed too.
 */
export function saveMigrations(
	tx: DbOrTx,
	actorId: string | null,
	typeId: string,
	migrations: readonly ItemMigration[],
) {
	for (const { id, before, after, converted, removed } of migrations) {
		tx.update(items)
			.set({ attributes: after, version: sql`${items.version} + 1` })
			.where(eq(items.id, id))
			.run()
		recordEvent(tx, {
			actorId,
			action: 'item.attributes_migrated',
			itemId: id,
			diff: { typeId, removed, converted, attributes: diffFields(before, after) },
		})
	}
	reindexItemsOfTypes(tx, typeAndDescendantIds(loadTypes(tx), typeId))
}

/** Compact per-key summary of field definition changes for the event log. */
export function fieldChanges(before: FieldDefinition[], after: FieldDefinition[]) {
	const old = new Map(before.map((f) => [f.key, f]))
	const out: Record<string, { from: unknown; to: unknown }> = {}
	for (const f of after) {
		const o = old.get(f.key)
		if (JSON.stringify(o) !== JSON.stringify(f)) out[f.key] = { from: o ?? null, to: f }
	}
	const kept = new Set(after.map((f) => f.key))
	for (const f of before) if (!kept.has(f.key)) out[f.key] = { from: f, to: null }
	const order = (l: FieldDefinition[]) => l.map((f) => f.key).join(',')
	if (order(before) !== order(after))
		out['(order)'] = { from: before.map((f) => f.key), to: after.map((f) => f.key) }
	return out
}

export function archiveItemType(
	db: AppDb,
	ctx: AuthCtx,
	input: { id: string; archived: boolean },
): void {
	db.transaction((tx) => {
		const { t } = loadEditable(tx, ctx, input.id)
		if (Boolean(t.archivedAt) === input.archived) return
		tx.update(itemTypes)
			.set({ archivedAt: input.archived ? new Date() : null })
			.where(eq(itemTypes.id, t.id))
			.run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: input.archived ? 'item_type.archived' : 'item_type.unarchived',
			diff: { typeId: t.id },
		})
	})
}

/** Deletes a type without items and without subtypes (otherwise 409: archive instead). */
export function deleteItemType(db: AppDb, ctx: AuthCtx, input: { id: string }): void {
	db.transaction((tx) => {
		const { types, t } = loadEditable(tx, ctx, input.id)
		if (types.some((x) => x.parentId === t.id)) throw new ItemTypeError(409, 'HAS_CHILDREN')
		const used = tx.select({ n: count() }).from(items).where(eq(items.typeId, t.id)).get()
		if ((used?.n ?? 0) > 0) throw new ItemTypeError(409, 'HAS_ITEMS')
		tx.delete(itemTypes).where(eq(itemTypes.id, t.id)).run()
		recordEvent(tx, {
			actorId: ctx.userId,
			action: 'item_type.deleted',
			diff: {
				typeId: t.id,
				name: t.name,
				parentId: t.parentId,
				tracking: t.tracking,
				fields: t.fields,
			},
		})
	})
}

// --- Helpers for the items feature ----------------------------------------------------

/**
 * Preview (and result) of moving an item to another type: which values carry
 * over, which become legacy ("Alte Felder"), which are lost, and which required
 * fields of the new type are still empty. Write `plan.attributes` on confirm.
 */
export function planItemTypeChange(
	db: DbOrTx,
	input: { attributes: Record<string, unknown>; toTypeId: string },
): MigrationPlan {
	return planAttributes(effectiveFieldsForType(db, input.toTypeId), input.attributes ?? {})
}

/**
 * Server-side attribute check for saving an item: validates active fields,
 * carries legacy values over from `previous` (see prepareAttributes), and
 * rejects references to users that don't exist. Item references are the items
 * feature's job (they need the visibility predicate).
 */
export function prepareItemAttributes(
	db: DbOrTx,
	input: {
		typeId: string
		attributes: Record<string, unknown>
		previous?: Record<string, unknown>
	},
): ReturnType<typeof prepareAttributes> {
	const fields = effectiveFieldsForType(db, input.typeId)
	const r = prepareAttributes(fields, input.attributes ?? {}, input.previous ?? {})
	if (!r.ok) return r
	const userFields = fields.filter((f) => f.kind === 'user' && !f.hidden)
	if (userFields.length === 0) return r
	const idsOf = (f: FieldDefinition) => listOf(r.attributes[f.key]).map(String)
	const known = userNames(db, userFields.flatMap(idsOf))
	const errors: Record<string, string> = {}
	for (const f of userFields)
		if (idsOf(f).some((id) => !known.has(id))) errors[f.key] = m.field_error_unknown_user()
	return Object.keys(errors).length ? { ok: false, errors } : r
}
