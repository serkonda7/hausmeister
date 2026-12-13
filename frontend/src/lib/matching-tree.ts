import type { TreeNode } from 'shared/src/item-types/tree'

// Keep the path to each match so equally named children stay distinguishable.
export function matchingTree<T extends { name: string }>(
	nodes: TreeNode<T>[],
	term: string,
): TreeNode<T>[] {
	if (!term) return nodes
	return nodes.flatMap((node) => {
		const children = matchingTree(node.children, term)
		return children.length || node.name.toLowerCase().includes(term)
			? [{ ...node, children }]
			: []
	})
}
