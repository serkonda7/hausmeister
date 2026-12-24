// Job handlers of the attachments feature (registered by backend/src/jobs/handlers.ts).
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { nextDailyInBerlin } from '../jobs/schedule'
import { addJobHandler, type JobRegistry } from '../jobs/worker'
import { collectBlobIfUnreferenced, GC_JOB, SWEEP_JOB, sweepOrphanBlobs, THUMB_JOB } from './gc'
import type { BlobStore } from './storage'
import { ensureThumbnail } from './thumbs'

const shaPayload = type({ sha256: /^[0-9a-f]{64}$/ })

export function addAttachmentJobs(registry: JobRegistry, store: BlobStore) {
	addJobHandler(
		registry,
		THUMB_JOB,
		async (payload, { db }) => {
			const { sha256 } = shaPayload.assert(payload)
			// Deleted again before the job ran: nothing to do.
			if (!store.hasBlob(sha256) || collectBlobIfUnreferenced(db, store, sha256)) return
			await ensureThumbnail(store, sha256)
		},
		{ maxAttempts: 3, backoffBaseMs: 10_000 },
	)
	addJobHandler(registry, GC_JOB, (payload, { db }) => {
		collectBlobIfUnreferenced(db, store, shaPayload.assert(payload).sha256)
	})
	addJobHandler(
		registry,
		SWEEP_JOB,
		(_payload, { db }) => {
			const r = sweepOrphanBlobs(db, store)
			if (r.blobs || r.thumbs || r.tmp) console.log('[attachments] sweep removed', r)
		},
		{ recurring: { next: (now) => nextDailyInBerlin(now, 3, 30) } },
	)
}
