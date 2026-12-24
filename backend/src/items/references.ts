// Item references in `item`-kind attribute fields that point at items the
// caller cannot see. Their ids never leave the server (the name was always
// withheld; the id alone confirms the item exists and lets it be correlated).
//
// Round trip: responses carry the attributes without hidden ids plus
// `hiddenReferences` (field key -> how many were left out). On save the client
// sends what it saw; restoreHiddenReferences puts the hidden ids back first, so
// an editor can neither see nor accidentally drop them:
//  - multiple fields: hidden ids are appended to whatever the client sends;
//  - single fields: an empty value keeps the hidden reference; choosing another
//    item replaces it (the form says so next to the field).
// Legacy values (fields the type no longer has) have no known kind; a string
// there that is the id of an existing hidden item is stripped the same way
// (prepareItemAttributes keeps legacy values on save).
import { type FieldDefinition, isMultiple, listOf } from 'shared/src/item-types/fields'
import type { AuthCtx } from '../authz/ctx'
import type { DbOrTx } from '../db/client'
import { hiddenItemIds, visibleItemIds } from './placement'

/**
 * Ids ctx cannot see: in `item` fields (hidden fields included; missing items
 * count as hidden, so a stripped id never tells "exists" from "deleted"), and
 * in legacy values (only ids of existing items).
 */
export function hiddenReferenceIds(
	db: DbOrTx,
	ctx: AuthCtx,
	fields: readonly FieldDefinition[],
	attributes: Record<string, unknown>,
): Set<string> {
	const known = new Set(fields.map((f) => f.key))
	const refs: string[] = []
	const legacy: string[] = []
	for (const f of fields)
		if (f.kind === 'item')
			for (const x of listOf(attributes[f.key])) if (typeof x === 'string') refs.push(x)
	for (const [k, v] of Object.entries(attributes))
		if (!known.has(k)) for (const x of listOf(v)) if (typeof x === 'string') legacy.push(x)
	const visible = visibleItemIds(db, ctx, refs)
	return new Set([...refs.filter((id) => !visible.has(id)), ...hiddenItemIds(db, ctx, legacy)])
}

/** The attributes without hidden ids, and per field how many were removed. */
export function stripHiddenReferences(
	fields: readonly FieldDefinition[],
	attributes: Record<string, unknown>,
	hidden: ReadonlySet<string>,
): { attributes: Record<string, unknown>; hiddenReferences: Record<string, number> } {
	const out = { ...attributes }
	const counts: Record<string, number> = {}
	if (hidden.size === 0) return { attributes: out, hiddenReferences: counts }
	const kind = new Map(fields.map((f) => [f.key, f.kind]))
	for (const key of Object.keys(out)) {
		const k = kind.get(key)
		if (k !== undefined && k !== 'item') continue
		const v = out[key]
		const kept = listOf(v).filter((x) => !(typeof x === 'string' && hidden.has(x)))
		const removed = listOf(v).length - kept.length
		if (!removed) continue
		counts[key] = removed
		if (Array.isArray(v)) out[key] = kept
		else delete out[key]
	}
	return { attributes: out, hiddenReferences: counts }
}

/** The client's attributes with the hidden ids of `previous` put back (see top of file). */
export function restoreHiddenReferences(
	fields: readonly FieldDefinition[],
	input: Record<string, unknown>,
	previous: Record<string, unknown>,
	hidden: ReadonlySet<string>,
): Record<string, unknown> {
	if (hidden.size === 0) return input
	const out = { ...input }
	for (const f of fields) {
		if (f.kind !== 'item' || f.hidden) continue
		const prev = listOf(previous[f.key]).filter(
			(x): x is string => typeof x === 'string' && hidden.has(x),
		)
		if (prev.length === 0) continue
		const v = out[f.key]
		if (isMultiple(f)) {
			const list = listOf(v)
			out[f.key] = [...list, ...prev.filter((id) => !list.includes(id))]
		} else if (v === undefined || v === null || v === '') {
			out[f.key] = prev[0]
		}
	}
	return out
}
