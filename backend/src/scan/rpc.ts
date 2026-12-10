// Procedures for scanning and label sheets.
import 'shared/src/arktype.config'
import { type } from 'arktype'
import { getEnv } from '../env'
import { getLabels, labelsInput } from '../labels/service'
import { procedure } from '../rpc/procedure'
import { itemsDb } from '../search/ready'
import { lookupCode } from './service'

export const scanRpc = {
	/** A scanned or typed code -> CodeLookup (item, location, or matching items). */
	lookup: procedure({ input: type({ code: '1 <= string <= 300' }) }, ({ ctx, data }) =>
		lookupCode(itemsDb(), ctx, data.code),
	),

	/** LabelSheet for the given items and locations (visible ones only). */
	labels: procedure({ input: labelsInput }, ({ ctx, data }) =>
		getLabels(itemsDb(), ctx, getEnv().ORIGIN, data),
	),
}
