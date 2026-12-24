// Every job handler of the app. A feature adds its handlers here.
import { addAttachmentJobs } from '../attachments/jobs'
import { getBlobStore } from '../attachments/storage'
import { addDateReminderJobs } from '../reminders/dates'
import type { JobRegistry } from './worker'

export function createJobRegistry(): JobRegistry {
	const registry: JobRegistry = new Map()
	addAttachmentJobs(registry, getBlobStore())
	addDateReminderJobs(registry)
	return registry
}
