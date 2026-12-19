import 'shared/src/arktype.config'
import { type } from 'arktype'
import { isValidIsoDate } from 'shared/src/iso-date'
import { idSchema } from 'shared/src/items/inputs'

const day = type('string').narrow((v) => isValidIsoDate(v))
export const listInput = type({ itemId: idSchema })
const ref = { itemId: idSchema, taskId: idSchema, version: 'number.integer >= 1' } as const
const schedule = {
	title: type('string.trim').to('1 <= string <= 120'),
	dueOn: day,
	every: '1 <= number.integer <= 365',
	unit: "'days' | 'months'",
	assigneeId: idSchema.or('null'),
} as const
export const changeInput = type({ action: "'create'", itemId: idSchema, ...schedule })
	.or({ action: "'edit'", ...ref, ...schedule })
	.or({ action: "'postpone'", ...ref, dueOn: day })
	.or({ action: "'stop'", ...ref })
	.or({
		action: "'complete'",
		...ref,
		completedOn: day,
		costCents: '(0 <= number.integer <= 999999999) | null',
		note: 'string <= 2000',
		documents: idSchema.array().atMostLength(30),
	})
export type Change = typeof changeInput.infer
