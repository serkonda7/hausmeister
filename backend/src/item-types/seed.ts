// The seed event keeps deleted starter templates from returning on restart.
import { eq } from 'drizzle-orm'
import type { AppDb } from '../db/client'
import { events, itemTypes } from '../db/schema'
import { STARTER_TEMPLATES } from './templates'

export const TEMPLATES_SEEDED_ACTION = 'item_type.templates_seeded'

/** Returns true when templates were inserted by this call. */
export function seedStarterTemplates(db: AppDb): boolean {
	return db.transaction((tx) => {
		const marker = tx
			.select({ id: events.id })
			.from(events)
			.where(eq(events.action, TEMPLATES_SEEDED_ACTION))
			.get()
		if (marker) return false
		const ids = new Map<string, string>()
		for (const t of STARTER_TEMPLATES) {
			const row = tx
				.insert(itemTypes)
				.values({
					name: t.name,
					icon: t.icon,
					tracking: t.tracking,
					parentId: t.parentKey ? (ids.get(t.parentKey) ?? null) : null,
					fields: t.fields,
					createdBy: null,
				})
				.returning({ id: itemTypes.id })
				.get()
			ids.set(t.key, row.id)
		}
		tx.insert(events)
			.values({
				itemId: null,
				actorId: null,
				action: TEMPLATES_SEEDED_ACTION,
				diff: { keys: [...ids.keys()] },
			})
			.run()
		return ids.size > 0
	})
}
