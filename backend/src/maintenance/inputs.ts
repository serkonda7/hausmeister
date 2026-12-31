import 'shared/src/arktype.config'
import { type } from 'arktype'
import { isValidIsoDate } from 'shared/src/iso-date'
import { idSchema } from 'shared/src/items/inputs'

const day = type('string').narrow((v) => isValidIsoDate(v))
const title = type('string.trim').to('1 <= string <= 120')
export const listInput = type({ itemId: idSchema })
export const openInput = type({
	'mine?': 'boolean',
	/** Only what is announced or overdue, and assigned to the caller or nobody. */
	'todo?': 'boolean',
})
export const historyInput = type({ 'cursor?': 'string <= 200' })
const version = 'number.integer >= 1' as const
const ref = { itemId: idSchema, taskId: idSchema, version } as const
const entryRef = { itemId: idSchema, entryId: idSchema, version } as const
const schedule = {
	title,
	dueOn: day,
	/** 0: one-off, without interval. */
	every: '0 <= number.integer <= 365',
	unit: "'days' | 'months'",
	assigneeId: idSchema.or('null'),
} as const
/** What was done: the fields of a history entry. */
const done = {
	completedOn: day,
	costCents: '(0 <= number.integer <= 999999999) | null',
	note: 'string <= 2000',
	documents: idSchema.array().atMostLength(30),
} as const
export const changeInput = type({ action: "'create'", itemId: idSchema, ...schedule })
	.or({ action: "'edit'", ...ref, ...schedule })
	.or({ action: "'postpone'", ...ref, dueOn: day })
	.or({ action: "'stop'", ...ref })
	.or({ action: "'complete'", ...ref, ...done })
	.or({ action: "'record'", itemId: idSchema, title, ...done })
	.or({ action: "'editEntry'", ...entryRef, title, ...done })
	.or({ action: "'deleteEntry'", ...entryRef })
export type Change = typeof changeInput.infer
