import type { TreeNode } from 'shared/src/item-types/tree'
import type { ComboboxOption } from '~/components/ui/combobox'
import { iconOf } from '~/components/ui/icons'
import { typeIconName } from '~/lib/item-types/icons'

type TypeRow = { id: string; name: string; icon?: string | null }

/**
 * Combobox options for a type tree, depth first: icon and name as the label,
 * the ancestors ("Werkzeug › Elektro") as the detail column.
 */
export function typeOptions(
	roots: readonly TreeNode<TypeRow>[],
	keep: (t: TreeNode<TypeRow>) => boolean = () => true,
): ComboboxOption[] {
	const out: ComboboxOption[] = []
	const seen = new Set<string>()
	const walk = (list: readonly TreeNode<TypeRow>[], path: string) => {
		for (const t of list) {
			if (seen.has(t.id)) continue
			seen.add(t.id)
			if (keep(t))
				out.push({
					value: t.id,
					label: t.name,
					icon: iconOf(typeIconName(t.icon)),
					detail: path,
				})
			walk(t.children, path ? `${path} › ${t.name}` : t.name)
		}
	}
	walk(roots, '')
	return out
}
