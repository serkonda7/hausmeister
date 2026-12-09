// Nitro runtime plugin: runs once when the server process starts (the app
// bundle itself is loaded lazily on the first request). Fails fast on bad
// configuration and applies pending DB migrations before any request is served.
// On a fresh instance it also prints the first-admin invite link.
import { definePlugin } from 'nitro'
import { bootstrapInviteAtStartup } from './auth/invites'
import { getDb } from './db/client'
import { getEnv } from './env'
import { seedStarterTemplates } from './item-types/seed'
import { registerAllJobHandlers } from './jobs/handlers'
import { startJobWorker } from './jobs/worker'
import { installGracefulShutdown } from './shutdown'

export default definePlugin((nitroApp) => {
	try {
		const env = getEnv()
		// The process-wide connection (snapshot + migrations on first open), shared
		// with the app bundle through globalThis; shutdown closes it.
		const db = getDb()
		// Starter item types, once per instance; see item-types/seed.ts.
		seedStarterTemplates(db)
		// First admin (README "First admin"): while there are no users at all,
		// print a fresh one-time admin invite link. Nothing is printed afterwards.
		const link = bootstrapInviteAtStartup(db, env.ORIGIN)
		if (link) {
			console.log(
				`[bootstrap] No users yet. Create the first admin (link valid 24 h, usable once):\n[bootstrap] ${link}`,
			)
		}
		// Job worker: thumbnails, blob cleanup; later reminders etc.
		registerAllJobHandlers()
		startJobWorker(db)
		// SIGTERM/SIGINT: drain requests, stop the worker, close SQLite, exit 0.
		if (env.isProduction) installGracefulShutdown(nitroApp.hooks)
	} catch (err) {
		console.error('[startup] fatal:', err instanceof Error ? err.message : err)
		process.exit(1)
	}
})
