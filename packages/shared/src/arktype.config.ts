// ArkType's global options. Imported first by every module that creates a Type (and named as `config` in each workspace's ark.json for the precompile build).
import { configure } from 'arktype/config'

configure({
	// Objects drop keys they don't declare, so parsed input can be spread into a row or an answer as is.
	onUndeclaredKey: 'delete',
	// An optional key may also be present as undefined (the tsconfig doesn't set exactOptionalPropertyTypes).
	exactOptionalPropertyTypes: false,
})
