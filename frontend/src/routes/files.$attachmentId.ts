import { createFileRoute } from '@tanstack/solid-router'
import { serveAttachment } from 'backend/src/attachments/serve'
import { getBlobStore } from 'backend/src/attachments/storage'
import { withAuth } from 'backend/src/auth/context'
import { getDb } from 'backend/src/db/client'

// GET /files/:attachmentId[?size=thumb][&download=1]: authorized file download
//. 404 for unknown ids, invisible items and receipts below `edit`.
export const Route = createFileRoute('/files/$attachmentId')({
	server: {
		handlers: {
			GET: withAuth<{ request: Request; params: { attachmentId: string } }>(
				({ request, params }, ctx) =>
					serveAttachment(getDb(), ctx, getBlobStore(), request, params.attachmentId),
			),
		},
	},
})
