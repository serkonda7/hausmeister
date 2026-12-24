// Procedures for tags. Rename, recolour, merge and delete need the right `tags` (checked again in ./service.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema, mergeTagsInput, updateTagInput } from 'shared/src/items/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { deleteTag, listTags, mergeTags, updateTag } from './service'

const needs = 'tags'

export const tagsRpc = {
	/** TagSummary[] with visible-item counts. */
	list: procedure({}, ({ ctx }) => listTags(itemsDb(), ctx)),

	update: procedure({ needs, input: updateTagInput }, ({ ctx, data }) => {
		updateTag(itemsDb(), ctx, data)
		return ok
	}),

	/** Returns { items } (number of items re-tagged). */
	merge: procedure({ needs, input: mergeTagsInput }, ({ ctx, data }) =>
		mergeTags(itemsDb(), ctx, data),
	),

	/** Returns { items }. */
	delete: procedure({ needs, input: type({ id: idSchema }) }, ({ ctx, data }) =>
		deleteTag(itemsDb(), ctx, data),
	),
}
