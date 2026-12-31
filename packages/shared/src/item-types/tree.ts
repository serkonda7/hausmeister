// Type inheritance: a child type inherits its ancestors' fields
// and adds its own. Pure helpers over a flat list of type rows, usable on the
// client (live preview) and the server.
//
// Rules enforced by validateTypeTree:
//  - no parent cycles (a type can't be its own ancestor);
//  - a field key is unique along every ancestor chain: a child may not declare a
//    key that any ancestor declares, hidden ones included (hidden values are
//    still stored under that key). No overriding.
import type { FieldDefinition } from './fields'

export type TypeNodeLike = {
	id: string
	parentId: string | null
	fields: readonly FieldDefinition[]
}

export type EffectiveField = FieldDefinition & {
	/** The type that declares the field. */
	sourceTypeId: string
	/** True when declared by an ancestor, not by the type itself. */
	inherited: boolean
}

export const indexTypes = <T extends TypeNodeLike>(types: readonly T[]) =>
	new Map(types.map((t) => [t.id, t]))

/**
 * Ancestors from the root down to the direct parent (excluding `typeId`).
 * Stops at missing parents and at cycles instead of looping forever.
 */
export function ancestorIds(map: ReadonlyMap<string, TypeNodeLike>, typeId: string): string[] {
	const chain: string[] = []
	const seen = new Set([typeId])
	let cur = map.get(typeId)?.parentId ?? null
	while (cur && !seen.has(cur) && map.has(cur)) {
		chain.push(cur)
		seen.add(cur)
		cur = map.get(cur)?.parentId ?? null
	}
	return chain.reverse()
}

/** All fields of a type, ancestors' first (root first), then its own; hidden ones included. */
export function resolveFields(
	map: ReadonlyMap<string, TypeNodeLike>,
	typeId: string,
): EffectiveField[] {
	const out: EffectiveField[] = []
	for (const id of [...ancestorIds(map, typeId), typeId]) {
		const t = map.get(id)
		if (!t) continue
		for (const f of t.fields) out.push({ ...f, sourceTypeId: id, inherited: id !== typeId })
	}
	return out
}

type ParentLink = { id: string; parentId: string | null }

/** Sum each subtree once, from leaves up. Missing parents stop propagation.
 * A cycle cannot drain its child counts, so it cannot make the loop run forever. */
export function subtreeTotals(
	rows: readonly ParentLink[],
	counts: Pick<ReadonlyMap<string, number>, 'get'>,
) {
	const totals = new Map<string, number>()
	const remaining = new Map<string, number>()
	for (const { id, parentId } of rows) {
		totals.set(id, counts.get(id) ?? 0)
		if (parentId) remaining.set(parentId, (remaining.get(parentId) ?? 0) + 1)
	}
	const parents = new Map(rows.map((r) => [r.id, r.parentId]))
	const ready = rows.filter((r) => !remaining.has(r.id)).map((r) => r.id)
	while (ready.length) {
		const id = ready.pop()!
		const parent = parents.get(id)
		if (!parent || !totals.has(parent)) continue
		totals.set(parent, totals.get(parent)! + totals.get(id)!)
		const left = remaining.get(parent)! - 1
		remaining.set(parent, left)
		if (!left) ready.push(parent)
	}
	return totals
}

/** `typeId` plus every descendant id (item filters by "Tool" include subtypes). */
export function typeAndDescendantIds(types: readonly ParentLink[], typeId: string): string[] {
	return [...subtreeIds(types, [typeId])]
}

/** Visit overlapping subtrees only once, even when several roots were selected. */
export function subtreeIds(types: readonly ParentLink[], roots: readonly string[]): Set<string> {
	const seen = new Set<string>()
	if (!roots.length) return seen
	const children = new Map<string, string[]>()
	for (const t of types) {
		if (!t.parentId) continue
		const list = children.get(t.parentId) ?? []
		list.push(t.id)
		children.set(t.parentId, list)
	}
	const stack = [...roots]
	while (stack.length) {
		const id = stack.pop()!
		if (seen.has(id)) continue
		seen.add(id)
		stack.push(...(children.get(id) ?? []))
	}
	return seen
}

/** True if making `parentId` the parent of `typeId` would create a cycle. */
export function wouldCreateCycle(
	types: readonly TypeNodeLike[],
	typeId: string,
	parentId: string | null,
): boolean {
	if (!parentId) return false
	return typeAndDescendantIds(types, typeId).includes(parentId)
}

export type TreeProblem =
	| { code: 'cycle'; typeId: string }
	| { code: 'key_collision'; typeId: string; key: string; ancestorId: string }

/** Checks the whole forest for cycles and inherited key collisions. */
export function validateTypeTree(types: readonly TypeNodeLike[]): TreeProblem[] {
	const map = indexTypes(types)
	const problems: TreeProblem[] = []
	for (const t of types) {
		// cycle: walking up from t reaches t again
		const seen = new Set<string>()
		let cur: string | null = t.parentId
		let cyclic = false
		while (cur) {
			if (cur === t.id) {
				cyclic = true
				break
			}
			if (seen.has(cur)) break
			seen.add(cur)
			cur = map.get(cur)?.parentId ?? null
		}
		if (cyclic) {
			problems.push({ code: 'cycle', typeId: t.id })
			continue
		}
		const ancestorKeys = new Map<string, string>()
		for (const aid of ancestorIds(map, t.id))
			for (const f of map.get(aid)?.fields ?? []) ancestorKeys.set(f.key, aid)
		for (const f of t.fields) {
			const owner = ancestorKeys.get(f.key)
			if (owner)
				problems.push({
					code: 'key_collision',
					typeId: t.id,
					key: f.key,
					ancestorId: owner,
				})
		}
	}
	return problems
}

export type TreeNode<T> = T & { children: TreeNode<T>[]; depth: number }

/** Builds a sorted forest from flat rows (orphans become roots). */
export function buildTree<T extends { id: string; parentId: string | null; name: string }>(
	rows: readonly T[],
): TreeNode<T>[] {
	const nodes = new Map(rows.map((r) => [r.id, { ...r, children: [], depth: 0 } as TreeNode<T>]))
	const roots: TreeNode<T>[] = []
	for (const n of nodes.values()) {
		const parent = n.parentId ? nodes.get(n.parentId) : undefined
		if (parent && parent !== n) parent.children.push(n)
		else roots.push(n)
	}
	const sort = (list: TreeNode<T>[], depth: number, seen: Set<string>) => {
		list.sort((a, b) => a.name.localeCompare(b.name, 'de'))
		for (const n of list) {
			if (seen.has(n.id)) continue
			seen.add(n.id)
			n.depth = depth
			sort(n.children, depth + 1, seen)
		}
	}
	sort(roots, 0, new Set())
	return roots
}

/** Depth-first flattening of a forest, e.g. for an indented <select>. */
export function flattenTree<T>(roots: readonly TreeNode<T>[]): TreeNode<T>[] {
	const out: TreeNode<T>[] = []
	const seen = new Set<TreeNode<T>>()
	const walk = (list: readonly TreeNode<T>[]) => {
		for (const n of list) {
			if (seen.has(n)) continue
			seen.add(n)
			out.push(n)
			walk(n.children)
		}
	}
	walk(roots)
	return out
}
