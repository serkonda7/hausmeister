// Figures of the admin status page (/admin/status).
import { readFileSync, statfsSync } from 'node:fs'
import { cpus, loadavg } from 'node:os'
import { dirname, join } from 'node:path'
import { version } from '../../../package.json'
import { getBlobStore } from '../attachments/storage'
import { type StorageUsage, storageUsage } from '../attachments/usage'
import type { AppDb } from '../db/client'
import { getEnv } from '../env'
import { type EndpointTiming, slowestEndpoints } from '../http/request-timing'

export type SystemStatus = {
	version: string
	bunVersion: string
	startedAt: Date
	uptimeSeconds: number
	memoryBytes: number
	loadAverage: number[]
	/** Cores of the host, which the load average also covers. */
	cpuCores: number
	disk: { freeBytes: number; totalBytes: number }
	database: { sizeBytes: number; sqliteVersion: string }
	uploads: StorageUsage
	/** Latest known backups; null when none was recorded. */
	backups: { database: Date | null; uploads: Date | null }
	slowestEndpoints: EndpointTiming[]
}

/** Reads a timestamp written by deploy/backup-uploads.sh. */
function readBackupTime(name: 'database' | 'uploads'): Date | null {
	let text: string
	try {
		text = readFileSync(join(getEnv().BACKUP_STATUS_DIR, name), 'utf8')
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
			console.error(`[status] cannot read backup time of ${name}`, err)
		}
		return null
	}
	const at = new Date(text.trim())
	return Number.isNaN(at.getTime()) ? null : at
}

export async function systemStatus(db: AppDb): Promise<SystemStatus> {
	const uptimeSeconds = Math.floor(process.uptime())
	const disk = statfsSync(dirname(getEnv().DATABASE_PATH))
	const database = db.$client
		.query(
			`SELECT page_count * page_size AS sizeBytes, sqlite_version() AS sqliteVersion
       FROM pragma_page_count(), pragma_page_size()`,
		)
		.get() as SystemStatus['database']
	return {
		version,
		bunVersion: Bun.version,
		startedAt: new Date(Date.now() - uptimeSeconds * 1000),
		uptimeSeconds,
		memoryBytes: process.memoryUsage.rss(),
		loadAverage: loadavg(),
		cpuCores: cpus().length,
		disk: {
			freeBytes: disk.bavail * disk.bsize,
			totalBytes: disk.blocks * disk.bsize,
		},
		database,
		uploads: await storageUsage(db, getBlobStore()),
		backups: { database: readBackupTime('database'), uploads: readBackupTime('uploads') },
		slowestEndpoints: slowestEndpoints(),
	}
}
