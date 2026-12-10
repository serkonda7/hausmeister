// Procedures for attachments. Logic and permission checks live in ./service.ts; these add auth and input validation.
// The upload itself is the multipart route POST /api/v1/items/:itemId/attachments (./upload.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { ATTACHMENT_KINDS } from 'shared/src/attachments/rules'
import { getDb } from '../db/client'
import { procedure } from '../rpc/procedure'
import {
	deleteAttachment,
	listItemAttachments,
	reorderAttachments,
	setAttachmentKind,
	setCoverPhoto,
} from './service'

const id = type('1 <= string <= 64')

export const attachmentsRpc = {
	/** { level, attachments } for the item (receipts only from `edit`). */
	list: procedure({ input: type({ itemId: id }) }, ({ ctx, data }) =>
		listItemAttachments(getDb(), ctx, data.itemId),
	),

	delete: procedure({ input: type({ attachmentId: id }) }, ({ ctx, data }) =>
		deleteAttachment(getDb(), ctx, data.attachmentId),
	),

	setKind: procedure(
		{ input: type({ attachmentId: id, kind: type.enumerated(...ATTACHMENT_KINDS) }) },
		({ ctx, data }) => setAttachmentKind(getDb(), ctx, data),
	),

	reorder: procedure(
		{ input: type({ itemId: id, order: id.array().atLeastLength(1).atMostLength(500) }) },
		({ ctx, data }) => reorderAttachments(getDb(), ctx, data),
	),

	setCover: procedure({ input: type({ attachmentId: id }) }, ({ ctx, data }) =>
		setCoverPhoto(getDb(), ctx, data.attachmentId),
	),
}
