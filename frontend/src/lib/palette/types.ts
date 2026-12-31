// What the command palette (components/command-palette.tsx) lists.
import type { ItemStatus } from 'shared/src/items/constants'
import type { IconName } from '~/components/ui/icons'

/** A filter of the items list that a query can name ("status:verliehen", "werkzeug"). */
export type FilterFacet = { label: string } & (
	| { dimension: 'type' | 'loc' | 'tag'; value: string }
	| { dimension: 'status'; value: ItemStatus }
)

export type FilterDimension = FilterFacet['dimension']

export type FilterSuggestion = {
	/** In the order the query names them; at most one `type` and one `loc`. */
	facets: FilterFacet[]
	/** The words that name no filter, as typed. */
	search: string
}

export type PaletteItem = {
	/** Unique in the palette. */
	key: string
	label: string
	/** Secondary text at the right end. */
	detail?: string
	/** Target; missing for example searches. */
	href?: string
	/** Example search: choosing the item enters this query. */
	query?: string
	icon: IconName
	/** Filters of a prefiltered list, preferred when completing the query. */
	facets?: readonly FilterFacet[]
	/** Extra words the item matches without showing them. */
	keywords?: string
}

export type PaletteGroup = { key: string; label: string; items: PaletteItem[] }
