import type { TreeNode } from 'shared/src/item-types/tree'
import { normalizeSearchText } from 'shared/src/normalize'

// Ignores case and accents, like the item search.
// Keep the path to each match so equally named children stay distinguishable.
export function matchingTree<T extends { name: string }>(
	nodes: TreeNode<T>[],
	search: string,
): TreeNode<T>[] {
	const term = normalizeSearchText(search)
	if (!term) return nodes
	const matching = (list: TreeNode<T>[]): TreeNode<T>[] =>
		list.flatMap((node) => {
			const children = matching(node.children)
			return children.length || normalizeSearchText(node.name).includes(term)
				? [{ ...node, children }]
				: []
		})
	return matching(nodes)
}
