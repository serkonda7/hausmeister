// Procedures for attachments. Logic and permission checks live in ./service.ts; these add auth and input validation.
// The upload itself is the multipart route POST /api/v1/items/:itemId/attachments (./upload.ts).
import { ATTACHMENT_KINDS } from 'shared/src/attachments/rules'
import { z } from 'zod'
import { getDb } from '../db/client'
import { procedure } from '../rpc/procedure'
import {
	deleteAttachment,
	listItemAttachments,
	reorderAttachments,
	setAttachmentKind,
	setCoverPhoto,
} from './service'

const id = z.string().min(1).max(64)

export const attachmentsRpc = {
	/** { level, attachments } for the item (receipts only from `edit`). */
	list: procedure({ input: z.object({ itemId: id }) }, ({ ctx, data }) =>
		listItemAttachments(getDb(), ctx, data.itemId),
	),

	delete: procedure({ input: z.object({ attachmentId: id }) }, ({ ctx, data }) =>
		deleteAttachment(getDb(), ctx, data.attachmentId),
	),

	setKind: procedure(
		{ input: z.object({ attachmentId: id, kind: z.enum(ATTACHMENT_KINDS) }) },
		({ ctx, data }) => setAttachmentKind(getDb(), ctx, data),
	),

	reorder: procedure(
		{ input: z.object({ itemId: id, order: z.array(id).min(1).max(500) }) },
		({ ctx, data }) => reorderAttachments(getDb(), ctx, data),
	),

	setCover: procedure({ input: z.object({ attachmentId: id }) }, ({ ctx, data }) =>
		setCoverPhoto(getDb(), ctx, data.attachmentId),
	),
}
