// Checks a restored backup, read-only (`hausmeister verify-uploads`, used by deploy/restore-test.sh):
// the database is intact and every file it references exists in UPLOAD_DIR with the right content.
//
//   --before <ISO time>  only rows created before the upload backup started; newer files cannot be in it
//
// Plain bun:sqlite on purpose, like create-admin-invite.ts: no migrations, no jobs.
import { Database } from 'bun:sqlite'
import { join } from 'node:path'

const MAX_LISTED = 20

function fail(msg: string): never {
	console.error(`verify-uploads: ${msg}`)
	process.exit(1)
}

export async function verifyUploads(args: string[]) {
	let before = Number.MAX_SAFE_INTEGER
	if (args.length) {
		before = Date.parse(args[1] ?? '')
		if (args.length !== 2 || args[0] !== '--before' || Number.isNaN(before)) {
			console.error('usage: verify-uploads [--before <ISO time>]')
			process.exit(64)
		}
	}
	const db = new Database(process.env.DATABASE_PATH || './data/db/app.sqlite', {
		readonly: true,
		strict: true,
	})
	const integrity = db.query('PRAGMA integrity_check').get() as { integrity_check: string }
	if (integrity.integrity_check !== 'ok') fail(`database damaged: ${integrity.integrity_check}`)

	// Every table that stores blob hashes, so a new one is covered without a change here.
	const tables = db
		.query(
			"SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c WHERE m.type = 'table' AND c.name = 'sha256'",
		)
		.all() as { name: string }[]
	if (!tables.length) fail('no table with file references')
	const expected = new Set<string>()
	let newer = 0
	for (const { name } of tables) {
		const rows = db
			.query(`SELECT sha256, created_at AS at FROM "${name}" WHERE sha256 IS NOT NULL`)
			.all() as {
			sha256: string
			at: number
		}[]
		for (const { sha256, at } of rows) {
			if (at < before) expected.add(sha256)
			else newer++
		}
	}
	db.close()

	const root = process.env.UPLOAD_DIR || './data/uploads'
	const bad: string[] = []
	for (const sha of expected) {
		const file = Bun.file(join(root, sha.slice(0, 2), sha.slice(2, 4), sha))
		if (!(await file.exists())) {
			bad.push(`missing ${sha}`)
			continue
		}
		const hash = new Bun.CryptoHasher('sha256')
		for await (const chunk of file.stream()) hash.update(chunk)
		if (hash.digest('hex') !== sha) bad.push(`damaged ${sha}`)
	}
	for (const line of bad.slice(0, MAX_LISTED)) console.error(line)
	if (bad.length) fail(`${bad.length} of ${expected.size} referenced files missing or damaged`)
	console.log(
		`verify-uploads: ${expected.size} referenced files ok, ${newer} newer reference(s) skipped`,
	)
}
