// Procedures for the caller's own saved table filters.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { SAVED_FILTER_NAME_MAX, SAVED_FILTER_TABLES } from 'shared/src/saved-filters'
import { getDb } from '../db/client'
import { ok, procedure } from '../rpc/procedure'
import { deleteSavedFilter, listSavedFilters, saveFilter } from './service'

/** Characters of all values together, as JSON. */
const VALUES_MAX = 20_000

const table = type.enumerated(...SAVED_FILTER_TABLES)
const name = type('string.trim').to(`1 <= string <= ${SAVED_FILTER_NAME_MAX}`)
const values = type({ '[string]': 'string | string[]' }).narrow(
	(v, ctx) => JSON.stringify(v).length <= VALUES_MAX || ctx.reject({ message: 'too long' }),
)

export const savedFiltersRpc = {
	list: procedure({ input: type({ table }) }, ({ ctx, data }) =>
		listSavedFilters(getDb(), ctx, data.table),
	),
	save: procedure({ input: type({ table, name, values }) }, ({ ctx, data }) => {
		saveFilter(getDb(), ctx, data.table, { name: data.name, values: data.values })
		return ok
	}),
	delete: procedure({ input: type({ table, name }) }, ({ ctx, data }) => {
		deleteSavedFilter(getDb(), ctx, data.table, data.name)
		return ok
	}),
}
