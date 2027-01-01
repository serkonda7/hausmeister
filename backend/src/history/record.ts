// The one writer of the `events` log.
// Item and attachment events carry item_id; all others have item_id NULL.
// A diff must never carry secrets (passwords, tokens, hashes): secret-looking keys are refused, so a mistake fails loudly instead of leaking into the log.
// Exempt are keys users choose themselves: an attribute field "passport_no" must not break saving an item.
import type { DbOrTx } from '../db/client'
import { events } from '../db/schema'

/** Attribute changes appear in item diffs as "attributes.<key>": { from, to }. */
export const ATTRIBUTE_PREFIX = 'attributes.'

type ItemAction =
	| 'item.created'
	| 'item.updated'
	| 'item.moved'
	| 'item.status_changed'
	| 'item.type_changed'
	| 'item.owner_changed'
	| 'item.visibility_changed'
	| 'item.grant_set'
	| 'item.grant_removed'
	| 'item.deleted'
	// diff: { quantity: { from, to }, reason, note?, portion? } (portion: split items only; quantity is then the portion's).
	| 'item.stock_adjusted'
	// diff: { portions: { from, to } }, lists of { userId, quantity, minQuantity }.
	| 'item.stock_split'
	| 'item.loan_requested'
	| 'item.loan_approved'
	| 'item.loan_declined'
	| 'item.loan_cancelled'
	| 'item.loan_due_changed'
	| 'item.lent'
	| 'item.returned'
	| 'item.transfer_started'
	| 'item.transfer_declined'
	| 'item.transfer_cancelled'
	| 'item.attributes_migrated'
	| 'item.relation_added'
	| 'item.relation_removed'
	// diff: { shareId, expiresAt, locked } (locked: has a password).
	| 'item.share_created'
	| 'item.share_revoked'
	// diff: { attachmentId, kind, originalName }; kind_changed has kind: { from, to }.
	| 'attachment.added'
	| 'attachment.removed'
	| 'attachment.kind_changed'

type AppAction =
	| 'location.created'
	| 'location.updated'
	| 'location.moved'
	| 'location.deleted'
	// diff: { locationId, photoId }.
	| 'location.photo_added'
	| 'location.photo_removed'
	| 'tag.created'
	| 'tag.renamed'
	| 'tag.recolored'
	| 'tag.merged'
	| 'tag.deleted'
	| 'item_type.created'
	| 'item_type.updated'
	| 'item_type.archived'
	| 'item_type.unarchived'
	| 'item_type.deleted'
	// diff: { id, name, write }.
	| 'access_token.created'
	| 'access_token.revoked'
	| 'invite.created'
	| 'invite.revoked'
	| 'invite.accepted'
	| 'site.share_created'
	| 'site.share_revoked'
	| 'user.role_changed'
	| 'role.created'
	| 'role.updated'
	| 'role.deleted'
	| 'user.disabled'
	| 'user.enabled'
	| 'user.password_reset'

type EventInput = {
	/** Null: the server itself (built-in type updates, the operator CLI). */
	actorId: string | null
	diff: Record<string, unknown>
	at?: Date
} & ({ action: ItemAction; itemId: string } | { action: AppAction; itemId?: undefined })

/** Keys that look like secrets. Matched case-insensitively at any depth. */
const SECRET_KEY = /pass(word)?|token|hash|secret|credential/i
/** Diff entries keyed by attribute field keys, which users choose. */
const isUserKeyed = (key: string) =>
	key === 'attributes' || key === 'fields' || key.startsWith(ATTRIBUTE_PREFIX)

function findSecretKey(value: unknown, path = ''): string | null {
	if (value === null || typeof value !== 'object') return null
	for (const [k, v] of Object.entries(value)) {
		if (!path && isUserKeyed(k)) continue
		const p = path ? `${path}.${k}` : k
		if (SECRET_KEY.test(k)) return p
		const nested = findSecretKey(v, p)
		if (nested) return nested
	}
	return null
}

export function recordEvent(db: DbOrTx, { itemId, ...event }: EventInput) {
	const bad = findSecretKey(event.diff)
	if (bad) throw new Error(`Refusing to log secret-looking key "${bad}" in ${event.action}`)
	db.insert(events)
		.values({ ...event, itemId: itemId ?? null })
		.run()
}
