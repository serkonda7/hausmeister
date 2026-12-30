// Input schemas for creating and updating item types, shared by the schema
// editor (client-side check) and the procedures.
import '../arktype.config'
import { type } from 'arktype'
import { m } from '../paraglide/messages'
import { fieldListSchema } from './fields'
import { isTypeIcon } from './icons'

export const TRACKING_MODES = ['individual', 'stock'] as const
export type TrackingMode = (typeof TRACKING_MODES)[number]

const idSchema = type('1 <= string <= 64')

const nameError = () => m.types_error_name()

const iconSchema = type('string').narrow(
	(v, ctx) => isTypeIcon(v) || ctx.reject({ message: m.types_error_icon() }),
)

const common = type({
	name: type('string.trim').to(
		type.string.atLeastLength(1, nameError).atMostLength(80, nameError),
	),
	icon: iconSchema.or('null'),
	tracking: type.enumerated(...TRACKING_MODES),
	parentId: idSchema.or('null'),
	fields: fieldListSchema,
})

export const createItemTypeInput = common
export type CreateItemTypeInput = typeof createItemTypeInput.infer

export const updateItemTypeInput = common.merge({
	id: idSchema,
	/**
	 * The affected-item count from the migration preview the user confirmed.
	 * The update only applies a migration when this matches the current count.
	 */
	'confirmAffected?': 'number.safe & number.integer >= 0',
	/**
	 * Keys of own fields to delete for good, with their stored values.
	 * A field merely missing from `fields` is hidden instead.
	 */
	'deleteFields?': '(string <= 64)[] <= 100',
})
export type UpdateItemTypeInput = typeof updateItemTypeInput.infer

export const typeIconInput = type({ name: iconSchema })
export const typeIdInput = type({ id: idSchema })
export const archiveItemTypeInput = type({ id: idSchema, archived: 'boolean' })
