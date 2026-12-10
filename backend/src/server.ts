// Server entry: `bun src/server.ts` in development, the bundled dist/server.js in the image.
// Fails fast on bad configuration and applies pending DB migrations before the first request is served.
// On a fresh instance it also prints the first-admin invite link.
import { MAX_BODY_BYTES } from 'shared/src/attachments/rules'
import { createApp } from './app'
import { ensureBootstrapInvite } from './auth/invites'
import { getDb } from './db/client'
import { getEnv } from './env'
import { seedStarterTemplates } from './item-types/seed'
import { registerAllJobHandlers } from './jobs/handlers'
import { startJobWorker } from './jobs/worker'
import { itemsDb } from './search/ready'
import { installGracefulShutdown } from './shutdown'

function start() {
	const env = getEnv()
	// The process-wide connection (snapshot + migrations on first open); shutdown closes it.
	const db = getDb()
	// Starter item types, once per instance; see item-types/seed.ts.
	seedStarterTemplates(db)
	// Starter-type upgrade and search index check (search/ready.ts) before the first request.
	itemsDb()
	// First admin (README "First admin"): while there are no users at all, print a fresh one-time admin invite link. Nothing is printed afterwards.
	const link = ensureBootstrapInvite(db, env.ORIGIN)
	if (link) {
		console.log(
			`[bootstrap] No users yet. Create the first admin (link valid 24 h, usable once):\n[bootstrap] ${link}`,
		)
	}
	// Job worker: thumbnails, blob cleanup, reminders.
	registerAllJobHandlers()
	startJobWorker(db)

	// Production serves the built SPA too; in development Vite does and proxies the API here.
	const app = createApp({ publicDir: env.isProduction ? env.PUBLIC_DIR : undefined })
	const server = Bun.serve({
		port: env.PORT,
		hostname: env.HOST,
		fetch: app.fetch,
		// Above the upload limit (attachments/upload.ts answers ATTACHMENTS_TOO_LARGE itself).
		maxRequestBodySize: MAX_BODY_BYTES + 8_000_000,
	})
	console.log(`[server] listening on ${server.url}`)
	// SIGTERM/SIGINT: drain requests, stop the worker, close SQLite, exit 0.
	if (env.isProduction) installGracefulShutdown(server)
}

try {
	start()
} catch (err) {
	console.error('[startup] fatal:', err instanceof Error ? err.message : err)
	process.exit(1)
}
