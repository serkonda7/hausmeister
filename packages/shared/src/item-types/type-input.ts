// Input schemas for creating and updating item types, shared by the schema
// editor (client-side check) and the procedures.
import '../arktype.config'
import { type } from 'arktype'
import { m } from '../paraglide/messages'
import { fieldListSchema } from './fields'
import { isTypeIcon } from './icons'

export const TRACKING_MODES = ['individual', 'stock'] as const
export type TrackingMode = (typeof TRACKING_MODES)[number]

export const TYPE_KEY_PATTERN = /^[a-z][a-z0-9_]{0,47}$/

const idSchema = type('1 <= string <= 64')

const nameError = () => m.types_error_name()

const common = type({
	name: type('string.trim').to(
		type.string.atLeastLength(1, nameError).atMostLength(80, nameError),
	),
	icon: type('string')
		.narrow((v, ctx) => isTypeIcon(v) || ctx.reject({ message: m.types_error_icon() }))
		.or('null'),
	tracking: type.enumerated(...TRACKING_MODES),
	parentId: idSchema.or('null'),
	fields: fieldListSchema,
})

export const createItemTypeInput = common.merge({
	/** Stable English identifier; cannot be changed after creation. */
	key: type.string.matching(TYPE_KEY_PATTERN, () => m.types_error_key()),
})
export type CreateItemTypeInput = typeof createItemTypeInput.infer

export const updateItemTypeInput = common.merge({
	id: idSchema,
	/**
	 * The affected-item count from the migration preview the user confirmed.
	 * The update only applies a migration when this matches the current count.
	 */
	'confirmAffected?': 'number.safe & number.integer >= 0',
})
export type UpdateItemTypeInput = typeof updateItemTypeInput.infer

export const typeIdInput = type({ id: idSchema })
export const archiveItemTypeInput = type({ id: idSchema, archived: 'boolean' })

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/** Suggests a key from a (German) name: "Elektrowerkzeug" -> "elektrowerkzeug". */
export function suggestKey(name: string): string {
	const s = name
		.toLowerCase()
		.replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c)
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.replace(/^[0-9_]+/, '')
		.slice(0, 48)
		.replace(/_+$/, '')
	return s
}
