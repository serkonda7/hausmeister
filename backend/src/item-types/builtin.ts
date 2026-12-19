// Built-in item types: the templates in ./templates.ts become types on a fresh instance, and later template changes reach existing instances.
// Every start compares each template with its base (the template as last applied, table builtin_types) and merges the difference into the type, three-way:
// a property an admin changed stays as the admin left it, one the admin left alone follows the template.
//
// The merge never
//  - deletes a type or a field: a field dropped from a template stays, a dropped template leaves its type alone,
//  - changes a type's parent,
//  - recreates a built-in type an admin deleted,
//  - loses stored values: a field change that would remove item values waits, and is logged on every start, until an admin resolves the conflict.
//    Active admins get a notification when a held change first appears.
// Lossless conversions are migrated as on an admin's save, with an `item.attributes_migrated` event per item.
// A new template becomes a new type.
import { type } from 'arktype'
import { eq } from 'drizzle-orm'
import { deepEqual, diffFields } from 'shared/src/diff'
import {
	type FieldDefinition,
	fieldDefinitionSchema,
	parseStoredFields,
} from 'shared/src/item-types/fields'
import { planAttributes } from 'shared/src/item-types/migrate'
import { resolveFields, typeAndDescendantIds, validateTypeTree } from 'shared/src/item-types/tree'
import type { TrackingMode } from 'shared/src/item-types/type-input'
import type { AppDb, AppTx } from '../db/client'
import { builtinTypeConflicts, builtinTypes, events, items, itemTypes } from '../db/schema'
import { adminAudience, notify } from '../notifications/service'
import { reindexItemsOfTypes } from '../search/indexer'
import { fieldChanges, loadTypes, type TypeRecord } from './service'
import { STARTER_TEMPLATES, type StarterTemplate } from './templates'

/** Marker of the one-time seeding before builtin_types existed; read only to adopt such instances. */
const LEGACY_SEEDED_ACTION = 'item_type.templates_seeded'

export type BuiltinBase = {
	name: string
	icon: string | null
	tracking: TrackingMode
	parentKey: string | null
	fields: FieldDefinition[]
}

export type BuiltinSyncResult = {
	created: string[]
	updated: string[]
	/** Field changes that wait because applying them would remove stored values or collide with a field key. */
	held: { key: string; fields: string[] }[]
}

const asBase = (t: StarterTemplate): BuiltinBase => ({
	name: t.name,
	icon: t.icon,
	tracking: t.tracking,
	parentKey: t.parentKey ?? null,
	fields: t.fields.map((f) => ({ ...f })),
})

function parseBase(raw: unknown): BuiltinBase {
	const b = (raw ?? {}) as Partial<Record<keyof BuiltinBase, unknown>>
	return {
		name: typeof b.name === 'string' ? b.name : '',
		icon: typeof b.icon === 'string' ? b.icon : null,
		tracking: b.tracking === 'stock' ? 'stock' : 'individual',
		parentKey: typeof b.parentKey === 'string' ? b.parentKey : null,
		fields: parseStoredFields(b.fields),
	}
}

/**
 * Creates missing built-in types and merges template updates into existing ones, in one transaction.
 * `templates` is for trying out template changes; the server passes nothing.
 */
export function syncBuiltinTypes(
	db: AppDb,
	templates: readonly StarterTemplate[] = STARTER_TEMPLATES,
): BuiltinSyncResult {
	return db.transaction((tx) => {
		const result: BuiltinSyncResult = { created: [], updated: [], held: [] }
		if (!tx.select({ key: builtinTypes.key }).from(builtinTypes).limit(1).get())
			adoptLegacySeed(tx, templates)
		const rows = new Map(
			tx
				.select()
				.from(builtinTypes)
				.all()
				.map((r) => [r.key, r]),
		)
		// Parents come before their children, so a new child finds its parent's type.
		for (const t of templates) {
			const row = rows.get(t.key)
			if (!row) {
				const id = createBuiltin(tx, t, rows.get(t.parentKey ?? '')?.typeId ?? null)
				if (id) {
					rows.set(t.key, {
						key: t.key,
						typeId: id,
						base: asBase(t),
						updatedAt: new Date(),
					})
					result.created.push(t.key)
				} else result.held.push({ key: t.key, fields: t.fields.map((f) => f.key) })
				continue
			}
			// Deleted by an admin: stays deleted.
			if (!row.typeId) continue
			const base = parseBase(row.base)
			const target = asBase(t)
			if (deepEqual(base, target)) continue
			const r = updateBuiltin(tx, t.key, row.typeId, base, target)
			if (r.updated) result.updated.push(t.key)
			if (r.held.length) result.held.push({ key: t.key, fields: r.held })
		}
		syncConflictNotices(tx, templates, result.held)
		return result
	})
}

// Notifies active admins once per newly held field change, not on every start. The conflict table remembers what was held:
// an entry disappears when its conflict is resolved, so a recurring or different change to the same field notifies again.
function syncConflictNotices(
	tx: AppTx,
	templates: readonly StarterTemplate[],
	held: BuiltinSyncResult['held'],
) {
	const previous = new Map(
		tx
			.select()
			.from(builtinTypeConflicts)
			.all()
			.map((row) => [row.key, row.fields]),
	)
	const types = held.length ? loadTypes(tx) : []
	for (const { key, fields } of held) {
		const template = templates.find((t) => t.key === key)
		if (!template) continue
		const typeId =
			tx
				.select({ id: builtinTypes.typeId })
				.from(builtinTypes)
				.where(eq(builtinTypes.key, key))
				.get()?.id ?? null
		const type = types.find((t) => t.id === typeId)
		const entries = fields.map((k) => {
			const proposed = template.fields.find((f) => f.key === k) ?? null
			const label = proposed?.label ?? type?.fields.find((f) => f.key === k)?.label ?? k
			return { key: k, label, proposed }
		})
		const old = previous.get(key) ?? []
		previous.delete(key)
		const fresh = entries.filter(
			(e) => !old.some((o) => o.key === e.key && deepEqual(o.proposed, e.proposed)),
		)
		if (fresh.length) {
			const admins = adminAudience(tx)
			// Without an active admin, stay unrecorded so the first one is told.
			if (!admins.length) continue
			notify(tx, {
				userIds: admins,
				kind: 'item_type.conflict',
				itemId: null,
				payload: {
					typeId: type?.id ?? null,
					typeName: type?.name ?? template.name,
					fields: fresh.map((e) => e.label).join(', '),
				},
			})
		}
		if (deepEqual(old, entries)) continue
		tx.insert(builtinTypeConflicts)
			.values({ key, fields: entries })
			.onConflictDoUpdate({ target: builtinTypeConflicts.key, set: { fields: entries } })
			.run()
	}
	for (const key of previous.keys())
		tx.delete(builtinTypeConflicts).where(eq(builtinTypeConflicts.key, key)).run()
}

/** Inserts a template as a new type; null (and nothing written) when its field keys collide with its parent's. */
function createBuiltin(tx: AppTx, t: StarterTemplate, parentId: string | null): string | null {
	const types = loadTypes(tx)
	const id = Bun.randomUUIDv7()
	const now = new Date()
	const record: TypeRecord = {
		id,
		parentId: parentId && types.some((x) => x.id === parentId) ? parentId : null,
		name: t.name,
		icon: t.icon,
		tracking: t.tracking,
		fields: t.fields.map((f) => ({ ...f })),
		createdBy: null,
		createdAt: now,
		updatedAt: now,
		archivedAt: null,
	}
	if (validateTypeTree([...types, record]).some((p) => p.typeId === id)) return null
	tx.insert(itemTypes)
		.values({
			id,
			name: record.name,
			icon: record.icon,
			tracking: record.tracking,
			parentId: record.parentId,
			fields: record.fields,
			createdBy: null,
		})
		.run()
	tx.insert(builtinTypes)
		.values({ key: t.key, typeId: id, base: asBase(t) })
		.run()
	tx.insert(events)
		.values({
			itemId: null,
			actorId: null,
			action: 'item_type.created',
			diff: {
				typeId: id,
				builtin: t.key,
				name: record.name,
				parentId: record.parentId,
				tracking: record.tracking,
				fields: record.fields,
			},
		})
		.run()
	return id
}

// --- Merge ---------------------------------------------------------------------------

/** Three-way pick: the template's value unless the admin changed it. */
const pick = <T>(base: T, target: T, current: T): T => (deepEqual(current, base) ? target : current)

/** Properties every field kind has; they survive a kind change from the template. */
const COMMON_PROPS = ['label', 'required', 'hidden', 'help'] as const

/**
 * Merges one field the template changed from `b` to `t` into the admin's `c`.
 * A field whose kind the admin changed stays theirs: the template's kind-specific properties wouldn't fit it.
 */
function mergeField(b: FieldDefinition, t: FieldDefinition, c: FieldDefinition): FieldDefinition {
	if (c.kind !== b.kind) return c
	const bp = b as Record<string, unknown>
	const tp = t as Record<string, unknown>
	const cp = c as Record<string, unknown>
	const out: Record<string, unknown> = {}
	if (t.kind !== b.kind) {
		Object.assign(out, tp)
		for (const p of COMMON_PROPS) if (!deepEqual(cp[p], bp[p])) out[p] = cp[p]
	} else {
		for (const p of new Set([...Object.keys(cp), ...Object.keys(tp), ...Object.keys(bp)]))
			out[p] = pick(bp[p], tp[p], cp[p])
	}
	for (const p of Object.keys(out)) if (out[p] === undefined) delete out[p]
	const r = fieldDefinitionSchema(out)
	return r instanceof type.errors ? c : r
}

/**
 * The type's fields after the template moved from `base` to `target`. Held keys keep the admin's version (or stay absent).
 * Existing fields keep their place; a new template field goes after its predecessor in the template.
 */
function mergeFields(
	base: FieldDefinition[],
	target: FieldDefinition[],
	current: FieldDefinition[],
	held: ReadonlySet<string>,
): FieldDefinition[] {
	const b = new Map(base.map((f) => [f.key, f]))
	const t = new Map(target.map((f) => [f.key, f]))
	const out = current.map((f) => {
		const bf = b.get(f.key)
		const tf = t.get(f.key)
		return bf && tf && !held.has(f.key) ? mergeField(bf, tf, f) : f
	})
	target.forEach((f, i) => {
		if (b.has(f.key) || held.has(f.key) || out.some((x) => x.key === f.key)) return
		let at = out.length
		for (let j = i - 1; j >= 0; j--) {
			const k = out.findIndex((x) => x.key === target[j]!.key)
			if (k >= 0) {
				at = k + 1
				break
			}
		}
		if (at === out.length)
			for (let j = i + 1; j < target.length; j++) {
				const k = out.findIndex((x) => x.key === target[j]!.key)
				if (k >= 0) {
					at = k
					break
				}
			}
		out.splice(at, 0, { ...f })
	})
	return out
}

type Migration = {
	id: string
	before: Record<string, unknown>
	after: Record<string, unknown>
	converted: string[]
}

function updateBuiltin(
	tx: AppTx,
	key: string,
	typeId: string,
	base: BuiltinBase,
	target: BuiltinBase,
): { updated: boolean; held: string[] } {
	const types = loadTypes(tx)
	const current = types.find((t) => t.id === typeId)
	if (!current) return { updated: false, held: [] }
	const held = new Set<string>()
	let next: TypeRecord
	let migrations: Migration[]
	// Each round holds back at least one more key, or ends.
	for (;;) {
		next = {
			...current,
			name: pick(base.name, target.name, current.name),
			icon: pick(base.icon, target.icon, current.icon),
			tracking: pick(base.tracking, target.tracking, current.tracking),
			fields: mergeFields(base.fields, target.fields, current.fields, held),
		}
		const before = new Map(current.fields.map((f) => [f.key, f]))
		const changed = new Set(
			next.fields.filter((f) => !deepEqual(before.get(f.key), f)).map((f) => f.key),
		)
		const nextTypes = types.map((t) => (t.id === typeId ? next : t))
		const collisions = validateTypeTree(nextTypes).flatMap((p) =>
			p.code === 'key_collision' &&
			(p.typeId === typeId || p.ancestorId === typeId) &&
			changed.has(p.key)
				? [p.key]
				: [],
		)
		if (collisions.length) {
			for (const k of collisions) held.add(k)
			continue
		}
		const plan = planItems(tx, nextTypes, typeId, changed)
		if (plan.removing.size) {
			for (const k of plan.removing) held.add(k)
			continue
		}
		migrations = plan.migrations
		break
	}

	const byKey = new Map(base.fields.map((f) => [f.key, f]))
	const nextBase: BuiltinBase = {
		...target,
		fields: target.fields.flatMap((f) => {
			if (!held.has(f.key)) return [f]
			const old = byKey.get(f.key)
			return old ? [old] : []
		}),
	}
	if (!deepEqual(base, nextBase))
		tx.update(builtinTypes).set({ base: nextBase }).where(eq(builtinTypes.key, key)).run()

	const meta = diffFields(
		{ name: current.name, icon: current.icon, tracking: current.tracking },
		{ name: next.name, icon: next.icon, tracking: next.tracking },
	)
	const fields = fieldChanges(current.fields, next.fields)
	if (Object.keys(meta).length === 0 && Object.keys(fields).length === 0)
		return { updated: false, held: [...held] }

	tx.update(itemTypes)
		.set({ name: next.name, icon: next.icon, tracking: next.tracking, fields: next.fields })
		.where(eq(itemTypes.id, typeId))
		.run()
	for (const mig of migrations) {
		const row = tx
			.select({ version: items.version })
			.from(items)
			.where(eq(items.id, mig.id))
			.get()
		tx.update(items)
			.set({ attributes: mig.after, version: (row?.version ?? 1) + 1 })
			.where(eq(items.id, mig.id))
			.run()
		tx.insert(events)
			.values({
				itemId: mig.id,
				actorId: null,
				action: 'item.attributes_migrated',
				diff: {
					typeId,
					removed: [],
					converted: mig.converted,
					attributes: diffFields(mig.before, mig.after),
				},
			})
			.run()
	}
	// Search index: migrated values and renamed labels of the type and its subtypes.
	reindexItemsOfTypes(tx, typeAndDescendantIds(types, typeId))
	tx.insert(events)
		.values({
			itemId: null,
			actorId: null,
			action: 'item_type.updated',
			diff: { typeId, builtin: key, changes: meta, fields, migratedItems: migrations.length },
		})
		.run()
	return { updated: true, held: [...held] }
}

/**
 * Plans the attribute migration of the items of the type and its subtypes for the changed keys only.
 * `removing`: changed keys whose new definition would drop a stored value. Other values stay as stored.
 */
function planItems(
	tx: AppTx,
	nextTypes: TypeRecord[],
	typeId: string,
	changed: ReadonlySet<string>,
): { removing: Set<string>; migrations: Migration[] } {
	const removing = new Set<string>()
	const migrations: Migration[] = []
	if (changed.size === 0) return { removing, migrations }
	const ids = typeAndDescendantIds(nextTypes, typeId)
	const effective = new Map(ids.map((id) => [id, resolveFields(nextTypes, id)]))
	for (const id of ids) {
		const rows = tx
			.select({ id: items.id, attributes: items.attributes })
			.from(items)
			.where(eq(items.typeId, id))
			.all()
		for (const row of rows) {
			const before = (row.attributes ?? {}) as Record<string, unknown>
			const plan = planAttributes(effective.get(id) ?? [], before)
			for (const k of plan.removed) if (changed.has(k)) removing.add(k)
			const converted = plan.converted.filter((k) => changed.has(k))
			if (converted.length === 0) continue
			const after = { ...before }
			for (const k of converted) after[k] = plan.attributes[k]
			migrations.push({ id: row.id, before, after, converted })
		}
	}
	return { removing, migrations }
}

// --- Instances seeded before builtin_types ----------------------------------------------

type UpdateDiff = {
	typeId?: unknown
	changes?: Record<string, { from: unknown }>
	fields?: Record<string, { from: unknown }>
}

/**
 * The type as it was seeded: the current state with every admin edit rolled back, from the earliest
 * `item_type.updated` event touching each property (events keep the value before the change).
 */
function originalOf(t: TypeRecord, history: UpdateDiff[]): BuiltinBase {
	const meta: Pick<BuiltinBase, 'name' | 'icon' | 'tracking'> = {
		name: t.name,
		icon: t.icon,
		tracking: t.tracking,
	}
	const metaSeen = new Set<string>()
	const fields = new Map<string, FieldDefinition | null>(t.fields.map((f) => [f.key, f]))
	const fieldSeen = new Set<string>()
	let order: string[] | null = null
	for (const d of history) {
		for (const [k, v] of Object.entries(d.changes ?? {})) {
			if (!(k === 'name' || k === 'icon' || k === 'tracking') || metaSeen.has(k)) continue
			metaSeen.add(k)
			if (k === 'name' && typeof v.from === 'string') meta.name = v.from
			if (k === 'icon') meta.icon = typeof v.from === 'string' ? v.from : null
			if (k === 'tracking') meta.tracking = v.from === 'stock' ? 'stock' : 'individual'
		}
		for (const [k, v] of Object.entries(d.fields ?? {})) {
			if (k === '(order)') {
				if (!order && Array.isArray(v.from)) order = v.from.map(String)
				continue
			}
			if (fieldSeen.has(k)) continue
			fieldSeen.add(k)
			fields.set(k, v.from ? (parseStoredFields([v.from])[0] ?? null) : null)
		}
	}
	const keys = order ?? t.fields.map((f) => f.key)
	return {
		...meta,
		parentKey: null,
		fields: keys.flatMap((k) => {
			const f = fields.get(k)
			return f ? [f] : []
		}),
	}
}

/**
 * Links the types of an instance seeded before builtin_types to their templates, with their seeded state as base,
 * so admin edits made since then count as edits. Seeded types have no creator and were inserted in template order
 * just before the marker event. Unmatched seeded keys count as deleted.
 */
function adoptLegacySeed(tx: AppTx, templates: readonly StarterTemplate[]) {
	const marker = tx
		.select({ at: events.at, diff: events.diff })
		.from(events)
		.where(eq(events.action, LEGACY_SEEDED_ACTION))
		.get()
	if (!marker) return
	const rawKeys = (marker.diff as { keys?: unknown } | null)?.keys
	const keys = Array.isArray(rawKeys) ? rawKeys.map(String) : []
	if (keys.length === 0) return
	const at = marker.at.getTime()
	const seeded = loadTypes(tx)
		.filter(
			(t) =>
				t.createdBy === null &&
				t.createdAt.getTime() >= at - 60_000 &&
				t.createdAt.getTime() <= at + 1_000,
		)
		.sort((a, b) => (a.id < b.id ? -1 : 1))
	const history = new Map<string, UpdateDiff[]>()
	const updates = tx
		.select({ diff: events.diff })
		.from(events)
		.where(eq(events.action, 'item_type.updated'))
		.orderBy(events.at, events.id)
		.all()
	for (const { diff } of updates) {
		const d = (diff ?? {}) as UpdateDiff
		if (typeof d.typeId !== 'string') continue
		history.set(d.typeId, [...(history.get(d.typeId) ?? []), d])
	}
	const originals = new Map(seeded.map((t) => [t.id, originalOf(t, history.get(t.id) ?? [])]))
	const template = new Map(templates.map((t) => [t.key, t]))

	const matched = new Map<string, TypeRecord>()
	if (seeded.length === keys.length) {
		for (const [i, k] of keys.entries()) matched.set(k, seeded[i]!)
	} else {
		// Some seeded types were deleted: match the rest by seeded name, then by shared field keys.
		const free = new Set(seeded)
		const claim = (k: string, score: (t: TypeRecord) => number) => {
			let best: TypeRecord | undefined
			let bestScore = 0
			for (const t of free)
				if (score(t) > bestScore) {
					best = t
					bestScore = score(t)
				}
			if (!best) return
			matched.set(k, best)
			free.delete(best)
		}
		for (const k of keys) {
			const tpl = template.get(k)
			if (tpl) claim(k, (t) => (originals.get(t.id)?.name === tpl.name ? 1 : 0))
		}
		for (const k of keys) {
			const tpl = template.get(k)
			if (!tpl || matched.has(k)) continue
			const want = new Set(tpl.fields.map((f) => f.key))
			claim(k, (t) => {
				const have = originals.get(t.id)?.fields.map((f) => f.key) ?? []
				const shared = have.filter((x) => want.has(x)).length
				return shared * 2 > Math.max(want.size, have.length) ? shared : 0
			})
		}
	}

	for (const k of keys) {
		const t = matched.get(k)
		const tpl = template.get(k)
		const base = t
			? { ...originals.get(t.id)!, parentKey: tpl?.parentKey ?? null }
			: tpl
				? asBase(tpl)
				: {}
		tx.insert(builtinTypes)
			.values({ key: k, typeId: t?.id ?? null, base })
			.onConflictDoNothing()
			.run()
	}
}
