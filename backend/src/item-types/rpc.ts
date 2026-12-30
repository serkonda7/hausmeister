// Procedures for item types. Logic and permission checks live in ./service.ts (testable without a request); these only add auth and input validation.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import {
	archiveItemTypeInput,
	createItemTypeInput,
	typeIconInput,
	typeIdInput,
	updateItemTypeInput,
} from 'shared/src/item-types/type-input'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import {
	archiveItemType,
	createItemType,
	deleteItemType,
	getItemType,
	listActiveUsers,
	listItemTypes,
	loadTypeIcon,
	updateItemType,
} from './service'

export const itemTypesRpc = {
	/** All types as a tree. Every signed-in user may read types. */
	list: procedure(
		{ input: type({ 'includeArchived?': 'boolean' }).or('undefined') },
		({ ctx, data }) =>
			listItemTypes(itemsDb(), ctx, { includeArchived: data?.includeArchived }),
	),

	/** One type with own and effective (inherited) fields. */
	get: procedure({ input: typeIdInput }, ({ ctx, data }) => getItemType(itemsDb(), ctx, data.id)),

	create: procedure({ input: createItemTypeInput }, ({ ctx, data }) =>
		createItemType(itemsDb(), ctx, data),
	),

	/** Returns {status:"confirm", preview} when stored values would change (see service). */
	update: procedure({ input: updateItemTypeInput }, ({ ctx, data }) =>
		updateItemType(itemsDb(), ctx, data),
	),

	archive: procedure({ input: archiveItemTypeInput }, ({ ctx, data }) => {
		archiveItemType(itemsDb(), ctx, data)
		return ok
	}),

	delete: procedure({ input: typeIdInput }, ({ ctx, data }) => {
		deleteItemType(itemsDb(), ctx, data)
		return ok
	}),

	/** Makes a Tabler icon available at /api/v1/type-icons/:name, for the editor's preview. */
	loadIcon: procedure({ input: typeIconInput, needs: 'types.create' }, async ({ ctx, data }) => {
		await loadTypeIcon(itemsDb(), ctx, data.name)
		return ok
	}),

	/** Active users (id, display name) for the `user` field picker. */
	pickerUsers: procedure({ needs: 'people' }, ({ ctx }) => listActiveUsers(itemsDb(), ctx)),
}
