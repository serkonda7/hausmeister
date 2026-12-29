// Server entry: `bun src/server.ts` in development, the bundled dist/server.js in the image.
// Fails fast on bad configuration and applies pending DB migrations before the first request is served.
// On a fresh development instance it also prints the first-admin invite link.
import { MAX_PDF_BYTES } from 'shared/src/bibliography/document'
import { createApp } from './app'
import { ensureBootstrapInvite } from './auth/invites'
import { ensurePageIndex } from './bibliography/page-index'
import { getDb } from './db/client'
import { getEnv } from './env'
import { syncBuiltinTypes } from './item-types/builtin'
import { createJobRegistry } from './jobs/handlers'
import { startJobWorker } from './jobs/worker'
import { itemsDb } from './search/ready'
import { installGracefulShutdown } from './shutdown'

function start() {
	const env = getEnv()
	// The process-wide connection (snapshot + migrations on first open); shutdown closes it.
	const db = getDb()
	// Built-in item types: create new ones, merge template updates; see item-types/builtin.ts.
	const builtin = syncBuiltinTypes(db)
	if (builtin.created.length) console.log(`[types] created: ${builtin.created.join(', ')}`)
	if (builtin.updated.length) console.log(`[types] updated: ${builtin.updated.join(', ')}`)
	for (const h of builtin.held)
		console.warn(
			`[types] ${h.key}: template changes to ${h.fields.join(', ')} not applied (they would remove stored values or collide with a field key); adjust the type or the affected items`,
		)
	// Search index check (search/ready.ts) before the first request.
	itemsDb()
	const pages = ensurePageIndex(db)
	if (pages) console.log(`[search] indexed ${pages} scanned pages`)
	// Production uses the operator CLI. Keep one-time admin links out of server logs.
	const link = !env.isProduction && ensureBootstrapInvite(db, env.ORIGIN)
	if (link) {
		console.log(
			`[bootstrap] No users yet. Create the first admin (link valid 24 h, usable once):\n[bootstrap] ${link}`,
		)
	}
	// Job worker: thumbnails, blob cleanup, reminders.
	startJobWorker(db, createJobRegistry())

	// Production serves the built SPA too; in development Vite does and proxies the API here.
	const app = createApp({ publicDir: env.isProduction ? env.PUBLIC_DIR : undefined })
	const server = Bun.serve({
		port: env.PORT,
		hostname: env.HOST,
		fetch: app.fetch,
		// Above the largest upload, a scanned PDF (the upload handlers answer their own limits).
		maxRequestBodySize: MAX_PDF_BYTES + 8_000_000,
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
