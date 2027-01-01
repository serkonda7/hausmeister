// What the MCP server (./server.ts) offers an AI client: tools, declared like procedures (../rpc/procedure.ts).
//
//   tool({
//     name: 'get_item',
//     title: 'Gegenstand ansehen',
//     description: 'One item with its attributes, place and rights. Ids come from search_items.',
//     input: type({ id: idSchema }),
//     handler: ({ ctx, data }) => getItem(itemsDb(), ctx, data.id),
//   })
//
// Tools call the same services as the UI, so the rules of ../authz apply unchanged. Nothing here deletes, shares or administers.
import 'shared/src/arktype.config'
import type { type } from 'arktype'
import type { Action } from '../authz/actions'
import type { AuthCtx } from '../authz/ctx'

type ObjectSchema = type.Any<object>

type Options<S extends ObjectSchema> = {
	/** snake_case, unique over all tools. */
	name: string
	/** German, shown to people. */
	title: string
	/** English, read by the model: what it returns, when to use it, where its ids come from. */
	description: string
	/** An object, never a union: clients refuse a schema without `type: "object"` at the top. */
	input: S
	/** What a property means where its name and schema don't say; English, read by the model. */
	hints?: { [K in keyof S['inferIn']]?: string }
	/** Hidden from and refused to callers whose role doesn't allow it. */
	needs?: Action
	/** Changes data: hidden from and refused to read-only tokens. */
	write?: true
	/** Writes only: calling it again with the same input changes nothing more. */
	idempotent?: true
	handler: (args: { ctx: AuthCtx; data: S['infer'] }) => unknown
}

export type Tool = {
	readonly name: string
	readonly title: string
	readonly description: string
	readonly input: (data: unknown) => unknown
	readonly inputSchema: Record<string, unknown>
	readonly needs: Action | undefined
	readonly write: boolean
	readonly idempotent: boolean
	/** Called with validated `data`. May throw HttpError and may return Dates, or a promise. */
	readonly handler: (args: { ctx: AuthCtx; data: never }) => unknown
}

export function tool<S extends ObjectSchema>(opts: Options<S>): Tool {
	// Trimming, "" -> null and the like have no JSON Schema: the client sees what goes in, the validator does the rest.
	// Precompiled validators know no option but `target` and `fallback`; a morph's `base` is its input.
	const schema = opts.input.toJsonSchema({
		fallback: (c) => c.base ?? {},
	}) as Record<string, unknown>
	if (schema.type !== 'object') throw new Error(`The input of ${opts.name} must be an object.`)
	const properties = (schema.properties ?? {}) as Record<string, object>
	for (const [key, description] of Object.entries(opts.hints ?? {}))
		properties[key] = { ...properties[key], description }
	return {
		name: opts.name,
		title: opts.title,
		description: opts.description,
		input: opts.input,
		inputSchema: { ...schema, properties },
		needs: opts.needs,
		write: opts.write ?? false,
		idempotent: opts.idempotent ?? false,
		handler: opts.handler as Tool['handler'],
	}
}
