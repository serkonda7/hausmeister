// Optimistic locking for item writes.
import { and, eq } from 'drizzle-orm'
import type { DbOrTx } from '../db/client'
import { type Item, items, type NewItem } from '../db/schema'
import { conflict } from './errors'

/** VERSION_CONFLICT (409) unless the caller edited the current version. */
export function assertVersion(item: Pick<Item, 'version'>, version: number) {
	if (item.version !== version) throw conflict()
}

/**
 * Writes `set` and increments the version, but only if the row still has
 * `version` (belt and braces next to assertVersion). Returns the new version.
 */
export function writeVersioned(
	db: DbOrTx,
	id: string,
	version: number,
	set: Partial<NewItem>,
): number {
	const written = db
		.update(items)
		.set({ ...set, version: version + 1, updatedAt: new Date() })
		.where(and(eq(items.id, id), eq(items.version, version)))
		.returning({ id: items.id })
		.get()
	if (!written) throw conflict()
	return version + 1
}
