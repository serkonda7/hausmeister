// The start page's low-stock list. Kept light: the route's loader imports it.
import type { SearchItemsInput } from 'shared/src/items/inputs'

export const LOW_STOCK: SearchItemsInput = { lowStock: true, sort: 'name_asc', limit: 6 }
