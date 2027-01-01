// Maintenance tasks and upcoming dates.
import { type } from 'arktype'
import { isValidIsoDate } from 'shared/src/iso-date'
import { idSchema } from 'shared/src/items/inputs'
import type { AuthCtx } from '../../authz/ctx'
import { listInput, openInput } from '../../maintenance/inputs'
import { changeMaintenance, listMaintenance, listOpenMaintenance } from '../../maintenance/service'
import { listUpcomingDates } from '../../reminders/upcoming'
import { itemsDb } from '../../search/ready'
import { type Tool, tool } from '../tool'

// The field rules of ../../maintenance/inputs.ts, whose changeInput is a union and so no tool input.
const day = type('string').narrow((v) => isValidIsoDate(v))

const createInput = type({
	itemId: idSchema,
	title: type('string.trim').to('1 <= string <= 120'),
	dueOn: day,
	'every?': '0 <= number.integer <= 365',
	'unit?': "'days' | 'months'",
	'assigneeId?': idSchema.or('null'),
})

const completeInput = type({
	itemId: idSchema,
	taskId: idSchema,
	version: 'number.integer >= 1',
	completedOn: day,
	'costCents?': '(0 <= number.integer <= 999999999) | null',
	'note?': 'string <= 2000',
	'documents?': idSchema.array().atMostLength(30),
})

const tasksOf = (itemId: string, ctx: AuthCtx) => ({
	tasks: listMaintenance(itemsDb(), ctx, itemId).tasks,
})

export const maintenanceTools: Tool[] = [
	tool({
		name: 'list_open_maintenance',
		title: 'Offene Wartungen',
		description:
			'Open maintenance tasks of all items the caller may edit, most overdue first, with task id, version, due date and item.',
		input: openInput,
		hints: {
			mine: 'Only tasks assigned to the caller.',
			todo: 'Only those overdue or due soon, assigned to the caller or nobody.',
		},
		handler: ({ ctx, data }) => listOpenMaintenance(itemsDb(), ctx, data),
	}),
	tool({
		name: 'get_item_maintenance',
		title: 'Wartung ansehen',
		description:
			"One item's maintenance: open tasks (id, version), history with costs in euro cents, and possible assignees (editors). Needs edit rights on the item.",
		input: listInput,
		hints: { itemId: 'From search_items.' },
		handler: ({ ctx, data }) => listMaintenance(itemsDb(), ctx, data.itemId),
	}),
	tool({
		name: 'list_upcoming_dates',
		title: 'Anstehende Termine',
		description:
			'Reminder dates of items (e.g. warranty, inspection) within the next 30 days. Maintenance tasks are separate: see list_open_maintenance.',
		input: type({}),
		handler: ({ ctx }) => listUpcomingDates(itemsDb(), ctx),
	}),
	tool({
		name: 'create_maintenance',
		title: 'Wartung anlegen',
		description:
			"Adds a one-off or recurring maintenance task to an item and returns the item's open tasks.",
		input: createInput,
		hints: {
			itemId: 'From search_items.',
			title: 'Max 120 characters.',
			dueOn: 'YYYY-MM-DD, first due date.',
			every: 'Repeat interval in `unit`; 0 (default) = one-off.',
			unit: 'Default "months".',
			assigneeId: 'A user id from get_item_maintenance editors; null (default) = nobody.',
		},
		write: true,
		handler: ({ ctx, data }) => {
			const { every = 0, unit = 'months', assigneeId = null } = data
			changeMaintenance(itemsDb(), ctx, {
				...data,
				action: 'create',
				every,
				unit,
				assigneeId,
			})
			return tasksOf(data.itemId, ctx)
		},
	}),
	tool({
		name: 'complete_maintenance',
		title: 'Wartung erledigen',
		description:
			"Records that a task was done. A recurring task gets its next due date, a one-off is closed. Returns the item's open tasks.",
		input: completeInput,
		hints: {
			itemId: 'From list_open_maintenance.',
			taskId: 'Task id from list_open_maintenance or get_item_maintenance.',
			version: "The task's version from the same read.",
			completedOn: 'YYYY-MM-DD, not in the future.',
			costCents: 'Integer euro cents; null (default) = none.',
			note: 'Max 2000 characters.',
			documents: 'Attachment ids of this item (get_item).',
		},
		write: true,
		handler: ({ ctx, data }) => {
			const { costCents = null, note = '', documents = [] } = data
			changeMaintenance(itemsDb(), ctx, {
				...data,
				action: 'complete',
				costCents,
				note,
				documents,
			})
			return tasksOf(data.itemId, ctx)
		},
	}),
]
