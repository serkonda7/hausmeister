import { eq, isNull } from 'drizzle-orm'
import { normalizeSearchText } from 'shared/src/normalize'
import { LETTERS, secureRandomInt, SHORT_CODE_ALPHABET } from 'shared/src/short-code'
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

// Keep numbers (including leading zeroes) within each part of the path:
// Regal 2 → RE2, Regal 02 → R02, 1. OG → 1OG, Zimmer Anna → ZAN.
function abbreviation(name: string, width: number): string {
	const parts =
		normalizeSearchText(name)
			.toUpperCase()
			.match(/[A-Z]+|[0-9]+/g) ?? []
	const digits = parts.filter((part) => /^\d/.test(part)).join('')
	if (digits.length >= width) return digits.slice(-width)

	// Keep tokens in order (A1B). Reserve an initial per word, giving any
	// spare space to the final word, or to the first for names like Regal A.
	const words = parts.filter((part) => /^[A-Z]/.test(part))
	const available = width - digits.length
	const expand = words.length === 2 && words[1]!.length === 1 ? 0 : words.length - 1
	let remaining = available
	let word = 0
	let result = ''
	for (const part of parts) {
		if (/^\d/.test(part)) {
			result += part
			continue
		}
		const size = word++ === expand ? Math.max(1, available - words.length + 1) : 1
		const letters = part.slice(0, Math.min(remaining, size))
		result += letters
		remaining -= letters.length
	}
	return result.padEnd(width, 'O')
}

// OG / Zimmer Anna / Kleiderschrank → OZA KLE. At greater depths
// use one character from each of the three closest ancestors.
function pathPrefix(parents: { name: string }[]): string {
	const nearest = parents.slice(-3)
	return nearest
		.map((parent, i) =>
			abbreviation(parent.name, i === nearest.length - 1 ? 4 - nearest.length : 1),
		)
		.join('')
		.padEnd(3, 'O')
}

// Assign once so moving or renaming a location preserves printed labels.
export function uniqueLocationCode(db: DbOrTx, parentId: string | null, name: string): string {
	const own = abbreviation(name, 3)
	const raw = parentId ? pathPrefix(locationChain(db, parentId)) + own : `${own}OOO`
	// Six digits are reserved for items, even when both names are numeric.
	const base = /^\d{6}$/.test(raw) ? `O${raw.slice(1)}` : raw
	const code = [...base]
	// Resolve collisions by changing letters first, keeping shelf numbers intact.
	const positions = [...code.keys()].reverse()
	const letters = positions.filter((i) => LETTERS.includes(code[i]!))
	const digits = positions.filter((i) => !LETTERS.includes(code[i]!))
	const order = [...letters, ...digits]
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
		for (const i of order) {
			const alphabet = i === letters[0] ? LETTERS : SHORT_CODE_ALPHABET
			const next = (alphabet.indexOf(code[i]!) + 1) % alphabet.length
			code[i] = alphabet[next]!
			if (next !== 0) break
		}
	} while (code.join('') !== base)
	throw new Error('location code space exhausted')
}

// Migrations 0010 and 0011 clear old codes. Retry on open if the process stopped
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
