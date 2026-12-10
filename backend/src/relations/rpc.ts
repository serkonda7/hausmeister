// Procedures for item relations. Rules: ./service.ts.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { idSchema } from 'shared/src/items/inputs'
import { relationInput } from 'shared/src/relations/types'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { addItemRelation, listItemRelations, removeItemRelation } from './service'

export const relationsRpc = {
	/** ItemRelations: the item's relations whose other item the caller can see. */
	list: procedure({ input: type({ itemId: idSchema }) }, ({ ctx, data }) =>
		listItemRelations(itemsDb(), ctx, data.itemId),
	),

	/** Both items visible, edit on one of them. */
	add: procedure({ input: relationInput }, ({ ctx, data }) => {
		addItemRelation(itemsDb(), ctx, data)
		return ok
	}),

	remove: procedure({ input: relationInput }, ({ ctx, data }) => {
		removeItemRelation(itemsDb(), ctx, data)
		return ok
	}),
}
