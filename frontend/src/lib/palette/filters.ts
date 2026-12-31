// Queries naming filters of the items list ("werkzeug garage", "status:verliehen"):
// words naming a type, location, tag or status become /items params, the rest its search text.
import { flattenTree, type TreeNode } from 'shared/src/item-types/tree'
import { ITEM_STATUSES } from 'shared/src/items/constants'
import type { LocationNode, TagSummary } from 'shared/src/items/types'
import { normalizeSearchText } from 'shared/src/normalize'
import { m } from 'shared/src/paraglide/messages'
import { statusLabel } from '~/lib/items/labels'
import { type ItemsSearch, patchSearch } from '~/lib/items/list-search'
import { isAddQuery } from './commands'
import type { FilterDimension, FilterFacet, FilterSuggestion } from './types'

const MAX_SUGGESTIONS = 5
/** While a key misses its value, so that its choices are listed. */
const MAX_CHOICES = 20
/** Shortest word naming a filter by the start of its label. */
const MIN_PREFIX = 3
/** Shortest text to complete without a key. */
const MIN_COMPLETE = 2

const KEYS: Record<FilterDimension, () => string> = {
	type: m.palette_key_type,
	loc: m.palette_key_loc,
	tag: m.palette_key_tag,
	status: m.palette_key_status,
}
const DIMENSIONS = Object.keys(KEYS) as FilterDimension[]

/** Every filter a query can name; lists still loading are left out. */
export function filterFacets(data: {
	types: readonly TreeNode<{ id: string; name: string }>[] | undefined
	locations: readonly LocationNode[] | undefined
	tags: readonly TagSummary[] | undefined
}): FilterFacet[] {
	const named = (
		dimension: 'type' | 'loc' | 'tag',
		list: readonly { id: string; name: string }[],
	) => list.map((x): FilterFacet => ({ dimension, value: x.id, label: x.name }))
	return [
		...named('type', flattenTree(data.types ?? [])),
		...named('loc', flattenTree(data.locations ?? [])),
		...named('tag', data.tags ?? []),
		...ITEM_STATUSES.map((value): FilterFacet => ({
			dimension: 'status',
			value,
			label: statusLabel(value),
		})),
	]
}

/** The dimension a `<key>:<value>` word names, and its value. */
function keyed(word: string): { dimension: FilterDimension; value: string } | undefined {
	const colon = word.indexOf(':')
	if (colon < 0) return
	const key = normalizeSearchText(word.slice(0, colon))
	const dimension = DIMENSIONS.find((d) => normalizeSearchText(KEYS[d]()) === key)
	return dimension && { dimension, value: word.slice(colon + 1) }
}

type Option = { facet: FilterFacet; exact: boolean }
/** Words of the query and the filters they may name; without options they are searched for. */
type Slot = { words: string[]; options: Option[] }

/** Splits the query, giving each filter as many words as its label takes. */
function slots(words: readonly string[], facets: readonly FilterFacet[]): Slot[] {
	const labelled = facets.map((facet) => ({ facet, label: normalizeSearchText(facet.label) }))
	const out: Slot[] = []
	for (let i = 0; i < words.length;) {
		const key = keyed(words[i] ?? '')
		let end = i + 1
		while (end < words.length && !keyed(words[end] ?? '')) end++
		let options: Option[] = []
		for (; end > i; end--) {
			const [first = '', ...rest] = words.slice(i, end)
			const text = normalizeSearchText([key ? key.value : first, ...rest].join(' '))
			const prefix = key || (end === i + 1 && text.length >= MIN_PREFIX)
			options = labelled
				.filter(
					({ facet, label }) =>
						(!key || facet.dimension === key.dimension) &&
						(prefix ? label.startsWith(text) : label === text),
				)
				.map(({ facet, label }) => ({ facet, exact: label === text }))
			if (options.length || end === i + 1) break
		}
		out.push({
			words: words.slice(i, end),
			options: options.sort((a, b) => +b.exact - +a.exact),
		})
		i = end
	}
	return out
}

/** One type and one location at most; no filter twice. */
const clashes = (chosen: readonly FilterFacet[], f: FilterFacet) =>
	chosen.some(
		(c) =>
			c.dimension === f.dimension &&
			(f.dimension === 'type' || f.dimension === 'loc' || c.value === f.value),
	)

type Combo = { facets: FilterFacet[]; search: string[]; partial: number }

/** The filter combinations the query may mean, best first; none without a filter. */
export function suggestFilters(query: string, facets: readonly FilterFacet[]): FilterSuggestion[] {
	if (isAddQuery(query)) return []
	const words = query.split(/\s+/).filter(Boolean)
	const limit = words.some((w) => keyed(w)?.value === '') ? MAX_CHOICES : MAX_SUGGESTIONS
	let combos: Combo[] = [{ facets: [], search: [], partial: 0 }]
	for (const slot of slots(words, facets)) {
		combos = combos
			.flatMap((c) => [
				...slot.options
					.filter((o) => !clashes(c.facets, o.facet))
					.map((o) => ({
						facets: [...c.facets, o.facet],
						search: c.search,
						partial: c.partial + (o.exact ? 0 : 1),
					})),
				{ ...c, search: [...c.search, ...slot.words] },
			])
			// Fewest words left over, then most filters named in full. Cut to stay small.
			.sort((a, b) => a.search.length - b.search.length || a.partial - b.partial)
			.slice(0, MAX_CHOICES * 2)
	}
	const found = combos.filter((c) => c.facets.length)
	return found
		.filter((c) => c.search.length === found[0]?.search.length)
		.slice(0, limit)
		.map((c) => ({ facets: c.facets, search: c.search.join(' ') }))
}

/** The rest of the key or label being typed at the end of the query, '' without one. */
export function completeQuery(
	query: string,
	facets: readonly FilterFacet[],
	preferred: readonly FilterFacet[],
): string {
	if (/\s$/.test(query) || isAddQuery(query)) return ''
	const starts = [...query.matchAll(/\S+/g)].map((w) => w.index)
	const lower = (s: string) => s.toLocaleLowerCase()
	/** What the best of the labels adds to `typed`; a preferred one wins, then an exact one. */
	const rest = (typed: string, dimension?: FilterDimension) => {
		const text = lower(typed)
		const fits = (f: FilterFacet) =>
			(!dimension || f.dimension === dimension) && lower(f.label).startsWith(text)
		const hit =
			preferred.find(fits) ??
			facets.find((f) => fits(f) && lower(f.label) === text) ??
			facets.find(fits)
		return hit?.label.slice(typed.length)
	}
	// The value of the last key may have several words.
	const at = [...starts].reverse().find((i) => keyed(query.slice(i)))
	const key = at === undefined ? undefined : keyed(query.slice(at))
	const value = key && rest(key.value, key.dimension)
	if (value !== undefined) return value
	// Longest ending first, for labels of several words.
	for (const i of starts) {
		const typed = query.slice(i)
		if (typed.length < MIN_COMPLETE) break
		const label = rest(typed)
		if (
			i === starts.at(-1) &&
			!preferred.some((f) => lower(f.label).startsWith(lower(typed)))
		) {
			const name = DIMENSIONS.map((d) => `${KEYS[d]()}:`).find((k) =>
				k.startsWith(lower(typed)),
			)
			if (name) return name.slice(typed.length)
		}
		if (label !== undefined) return label
	}
	return ''
}

/** The /items search params of a suggestion. */
export function facetSearch(s: FilterSuggestion): ItemsSearch {
	return patchSearch(
		{},
		{
			type: s.facets.find((f) => f.dimension === 'type')?.value,
			loc: s.facets.find((f) => f.dimension === 'loc')?.value,
			status: s.facets.flatMap((f) => (f.dimension === 'status' ? [f.value] : [])),
			tag: s.facets.flatMap((f) => (f.dimension === 'tag' ? [f.value] : [])),
			q: s.search,
		},
	)
}
