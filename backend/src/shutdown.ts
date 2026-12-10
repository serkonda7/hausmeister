// Graceful shutdown (production): SIGTERM/SIGINT → stop accepting requests, let in-flight ones finish (at most 5 s), stop the job worker, checkpoint and close SQLite, exit 0.
// `docker stop` (and every `docker compose up -d` upgrade) sends SIGTERM and kills after 10 s, so all bounds together stay well below that.
// A deadline makes sure the process never hangs.
import { closeDb } from './db/client'
import { stopJobWorker } from './jobs/worker'

export type ShutdownDeps = {
	stopWorker: (o: { timeoutMs: number }) => Promise<boolean>
	closeDb: () => unknown
	log: (msg: string) => void
	/** How long a running job may take to finish (default 3 s). */
	jobTimeoutMs?: number
}

/** Stops the worker (bounded), then closes the database. Never throws. */
export async function runShutdown(d: ShutdownDeps): Promise<{ ok: boolean }> {
	let ok = true
	try {
		const finished = await d.stopWorker({ timeoutMs: d.jobTimeoutMs ?? 3_000 })
		if (!finished) {
			ok = false
			d.log('[shutdown] a job was still running; it will run again at the next start')
		}
	} catch (err) {
		ok = false
		d.log(`[shutdown] stopping the job worker failed: ${String(err)}`)
	}
	try {
		d.closeDb()
	} catch (err) {
		ok = false
		d.log(`[shutdown] closing the database failed: ${String(err)}`)
	}
	return { ok }
}

type Server = { stop: (closeActiveConnections?: boolean) => Promise<void> }

/** How long open requests may take to finish before they are cut off. */
const DRAIN_MS = 5_000

/**
 * Stops `server` on SIGTERM/SIGINT, then cleans up and exits (0, or 1 if something failed or the deadline hit).
 */
export function installGracefulShutdown(
	server: Server,
	o: { deadlineMs?: number; exit?: (code: number) => void } = {},
) {
	const exit = o.exit ?? ((code: number) => process.exit(code))
	const deadlineMs = o.deadlineMs ?? 9_000
	let signalled = false

	const onSignal = async (sig: NodeJS.Signals) => {
		if (signalled) return
		signalled = true
		console.log(`[shutdown] ${sig} received`)
		setTimeout(() => {
			console.error('[shutdown] deadline reached, exiting')
			exit(1)
		}, deadlineMs).unref()
		const drained = await Promise.race([
			server.stop().then(() => true),
			Bun.sleep(DRAIN_MS).then(() => false),
		])
		if (!drained) await server.stop(true)
		const { ok } = await runShutdown({ stopWorker: stopJobWorker, closeDb, log: console.log })
		console.log(`[shutdown] done${ok ? '' : ' with errors'}`)
		exit(ok ? 0 : 1)
	}
	process.on('SIGTERM', onSignal)
	process.on('SIGINT', onSignal)
}
