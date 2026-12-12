// Every job handler of the app, registered with the process-wide registry.
// Registered by src/server.ts before the worker starts. A feature adds its
// handlers here.
import { addAttachmentJobs } from '../attachments/jobs'
import { getBlobStore } from '../attachments/storage'
import { addDateReminderJobs } from '../reminders/dates'
import { jobRegistry } from './worker'

let done = false

export function registerAllJobHandlers() {
	if (done) return
	done = true
	const registry = jobRegistry()
	addAttachmentJobs(registry, getBlobStore)
	addDateReminderJobs(registry)
}
