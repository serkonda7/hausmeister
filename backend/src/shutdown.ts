// Graceful shutdown (production): SIGTERM/SIGINT → stop accepting requests, let in-flight ones finish (at most 5 s), stop the job worker, checkpoint and close SQLite, exit 0.
// `docker stop` (and every `docker compose up -d` upgrade) sends SIGTERM and kills after 10 s, so all bounds together stay well below that.
// A deadline makes sure the process never hangs.
import { closeDb } from './db/client'
import { stopJobWorker } from './jobs/worker'

/** How long open requests may take to finish before they are cut off. */
const DRAIN_MS = 5_000
/** How long a running job may take to finish. */
const JOB_TIMEOUT_MS = 3_000
/** The process exits after this long, whatever still hangs. */
const DEADLINE_MS = 9_000

/** Stops the worker (bounded), then closes the database. Never throws. */
async function cleanUp(): Promise<boolean> {
	let ok = true
	try {
		const finished = await stopJobWorker(JOB_TIMEOUT_MS)
		if (!finished) {
			ok = false
			console.log('[shutdown] a job was still running; it will run again at the next start')
		}
	} catch (err) {
		ok = false
		console.log(`[shutdown] stopping the job worker failed: ${String(err)}`)
	}
	try {
		closeDb()
	} catch (err) {
		ok = false
		console.log(`[shutdown] closing the database failed: ${String(err)}`)
	}
	return ok
}

type Server = { stop: (closeActiveConnections?: boolean) => Promise<void> }

/**
 * Stops `server` on SIGTERM/SIGINT, then cleans up and exits (0, or 1 if something failed or the deadline hit).
 */
export function installGracefulShutdown(server: Server) {
	let signalled = false

	const onSignal = async (sig: NodeJS.Signals) => {
		if (signalled) return
		signalled = true
		console.log(`[shutdown] ${sig} received`)
		setTimeout(() => {
			console.error('[shutdown] deadline reached, exiting')
			process.exit(1)
		}, DEADLINE_MS).unref()
		const drained = await Promise.race([
			server.stop().then(() => true),
			Bun.sleep(DRAIN_MS).then(() => false),
		])
		if (!drained) await server.stop(true)
		const ok = await cleanUp()
		console.log(`[shutdown] done${ok ? '' : ' with errors'}`)
		process.exit(ok ? 0 : 1)
	}
	process.on('SIGTERM', onSignal)
	process.on('SIGINT', onSignal)
}
