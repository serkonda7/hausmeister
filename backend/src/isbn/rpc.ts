// Procedure for the ISBN auto-fill. Logic: ./service.ts, ./lookup.ts.
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { lookupBook, lookupBookInput } from './service'

export const isbnRpc = {
	/** Admin/member. BookLookupResult: found (with name and attributes for the type), not_found, unavailable. */
	lookup: procedure({ input: lookupBookInput }, ({ ctx, data }) =>
		lookupBook(itemsDb(), ctx, data),
	),
}
