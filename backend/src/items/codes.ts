import { eq, isNull } from 'drizzle-orm'
import { normalizeSearchText } from 'shared/src/normalize'
import { LETTERS, secureRandomInt } from 'shared/src/short-code'
import type { AppDb, DbOrTx } from '../db/client'
import { items, locations } from '../db/schema'
import { locationChain } from '../locations/visibility'
import { reindexItems } from '../search/indexer'

export function uniqueItemCode(db: DbOrTx): string {
	const start = secureRandomInt(1_000_000)
	for (let i = 0; i < 1_000_000; i++) {
		const code = String((start + i) % 1_000_000).padStart(6, '0')
		if (!db.select({ id: items.id }).from(items).where(eq(items.shortCode, code)).get())
			return code
	}
	throw new Error('item code space exhausted')
}

function letters(name: string) {
	return (
		normalizeSearchText(name)
			.toUpperCase()
			.replace(/[^A-Z]/g, '') || 'O'
	)
}

// Keller → KEL OOO, Keller / Regal → KEL REG, Keller / Regal / Box → KRO BOX.
// Codes are assigned once so moving or renaming a location preserves printed labels.
export function uniqueLocationCode(db: DbOrTx, parentId: string | null, name: string): string {
	const parents = parentId ? locationChain(db, parentId) : []
	const own = letters(name).slice(0, 3).padEnd(3, 'O')
	const prefix =
		parents.length === 1
			? letters(parents[0]!.name).slice(0, 3)
			: parents
					.slice(-3)
					.map((p) => letters(p.name)[0])
					.join('')
	const base = parentId ? prefix.padEnd(3, 'O') + own : `${own}OOO`
	// Increment the rightmost letters first on collisions, retaining the path prefix.
	const code = [...base]
	do {
		const candidate = code.join('')
		if (
			!db
				.select({ id: locations.id })
				.from(locations)
				.where(eq(locations.shortCode, candidate))
				.get()
		)
			return candidate
		for (let i = code.length - 1; i >= 0; i--) {
			const next = (LETTERS.indexOf(code[i]!) + 1) % LETTERS.length
			code[i] = LETTERS[next]!
			if (next !== 0) break
		}
	} while (code.join('') !== base)
	throw new Error('location code space exhausted')
}

// Migration 0010 clears the old codes. Retry on open if the process stopped
// between the SQL migration and this transaction.
export function fillMissingCodes(db: AppDb) {
	db.transaction((tx) => {
		const missing = tx.select({ id: items.id }).from(items).where(isNull(items.shortCode)).all()
		for (const { id } of missing) {
			tx.update(items)
				.set({ shortCode: uniqueItemCode(tx) })
				.where(eq(items.id, id))
				.run()
		}
		if (missing.length)
			reindexItems(
				tx,
				missing.map((row) => row.id),
			)
		const places = tx
			.select({ id: locations.id, name: locations.name, parentId: locations.parentId })
			.from(locations)
			.where(isNull(locations.shortCode))
			.orderBy(locations.id)
			.all()
		for (const { id, parentId, name } of places) {
			tx.update(locations)
				.set({ shortCode: uniqueLocationCode(tx, parentId, name) })
				.where(eq(locations.id, id))
				.run()
		}
	})
}
