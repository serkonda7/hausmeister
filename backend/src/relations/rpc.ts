// Procedures for item relations. Rules: ./service.ts.
import { idSchema } from 'shared/src/items/inputs'
import { relationInput } from 'shared/src/relations/types'
import { z } from 'zod'
import { ok, procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { addItemRelation, listItemRelations, removeItemRelation } from './service'

export const relationsRpc = {
	/** ItemRelations: the item's relations whose other item the caller can see. */
	list: procedure({ input: z.object({ itemId: idSchema }) }, ({ ctx, data }) =>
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
