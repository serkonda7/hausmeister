// Job handlers of the bibliography (registered by backend/src/jobs/handlers.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import type { BlobStore } from '../attachments/storage'
import { addJobHandler, type JobRegistry } from '../jobs/worker'
import { OCR_JOB, readNextPage } from './documents'
import { FOLDER_JOB, syncFolder } from './folder'

const documentPayload = type({ documentId: 'string' })

export function addBibliographyJobs(registry: JobRegistry, store: BlobStore) {
	addJobHandler(
		registry,
		OCR_JOB,
		(payload, { db, signal }) =>
			readNextPage(db, store, documentPayload.assert(payload).documentId, signal),
		{ maxAttempts: 3, backoffBaseMs: 10_000 },
	)
	addJobHandler(registry, FOLDER_JOB, (payload, { db }) =>
		syncFolder(db, store, documentPayload.assert(payload).documentId),
	)
}
