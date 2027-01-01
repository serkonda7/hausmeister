// Cuts what a model has no use for (pictures, icons) from results that go into its context.
import type { ItemListRow } from 'shared/src/items/types'

export function listRow(row: ItemListRow) {
	const { typeIcon, photoId, createdAt, ownerKind, ownerId, tags, ...rest } = row
	return { ...rest, tags: tags.map(({ id, name }) => ({ id, name })) }
}
