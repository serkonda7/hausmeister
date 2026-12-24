// Display names of users by id (missing ids are left out: the user was deleted).
import { inArray } from 'drizzle-orm'
import { m } from 'shared/src/paraglide/messages'
import type { DbOrTx } from '../db/client'
import { users } from '../db/schema'

export function userNames(db: DbOrTx, ids: Iterable<string>): Map<string, string> {
	const unique = [...new Set(ids)]
	if (unique.length === 0) return new Map()
	const rows = db
		.select({ id: users.id, name: users.displayName })
		.from(users)
		.where(inArray(users.id, unique))
		.all()
	return new Map(rows.map((u) => [u.id, u.name]))
}

export const userName = (db: DbOrTx, id: string): string =>
	userNames(db, [id]).get(id) ?? m.history_unknown_actor()
