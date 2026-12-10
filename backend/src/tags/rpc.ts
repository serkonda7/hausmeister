// Procedures for tags. Rename, recolour, merge and delete are admin-only (checked again in ./service.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema, mergeTagsInput, recolorTagInput, renameTagInput } from 'shared/src/items/inputs'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { deleteTag, listTags, mergeTags, recolorTag, renameTag } from './service'

const roles = ['admin'] as const

export const tagsRpc = {
	/** TagSummary[] with visible-item counts. */
	list: procedure({}, ({ ctx }) => listTags(itemsDb(), ctx)),

	rename: procedure({ roles, input: renameTagInput }, ({ ctx, data }) => {
		renameTag(itemsDb(), ctx, data)
		return ok
	}),

	recolor: procedure({ roles, input: recolorTagInput }, ({ ctx, data }) => {
		recolorTag(itemsDb(), ctx, data)
		return ok
	}),

	/** Returns { items } (number of items re-tagged). */
	merge: procedure({ roles, input: mergeTagsInput }, ({ ctx, data }) =>
		mergeTags(itemsDb(), ctx, data),
	),

	/** Returns { items }. */
	delete: procedure({ roles, input: type({ id: idSchema }) }, ({ ctx, data }) =>
		deleteTag(itemsDb(), ctx, data),
	),
}
