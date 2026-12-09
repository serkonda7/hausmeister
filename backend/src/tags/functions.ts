// Server functions for tags. Rename,
// recolour, merge and delete are admin-only (checked again in ./service.ts).
import { createServerFn } from '@tanstack/solid-start'
import { idSchema, mergeTagsInput, recolorTagInput, renameTagInput } from 'shared/src/items/inputs'
import { z } from 'zod'
import { authMiddleware, roleMiddleware } from '../auth/middleware'
import { itemsDb } from '../search/ready'
import { deleteTag, listTags, mergeTags, recolorTag, renameTag } from './service'

const admin = roleMiddleware('admin')

/** TagSummary[] with visible-item counts. */
export const listTagsFn = createServerFn({ method: 'GET' })
	.middleware([authMiddleware])
	.handler(({ context: { ctx } }) => listTags(itemsDb(), ctx))

export const renameTagFn = createServerFn({ method: 'POST' })
	.middleware([admin])
	.validator(renameTagInput)
	.handler(({ context: { ctx }, data }) => {
		renameTag(itemsDb(), ctx, data)
		return { ok: true as const }
	})

export const recolorTagFn = createServerFn({ method: 'POST' })
	.middleware([admin])
	.validator(recolorTagInput)
	.handler(({ context: { ctx }, data }) => {
		recolorTag(itemsDb(), ctx, data)
		return { ok: true as const }
	})

/** Returns { items } (number of items re-tagged). */
export const mergeTagsFn = createServerFn({ method: 'POST' })
	.middleware([admin])
	.validator(mergeTagsInput)
	.handler(({ context: { ctx }, data }) => mergeTags(itemsDb(), ctx, data))

/** Returns { items }. */
export const deleteTagFn = createServerFn({ method: 'POST' })
	.middleware([admin])
	.validator(z.object({ id: idSchema }))
	.handler(({ context: { ctx }, data }) => deleteTag(itemsDb(), ctx, data))
