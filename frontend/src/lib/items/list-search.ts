// The items list's filter state as it lives in the URL (/items?…), so a
// filtered view can be bookmarked, shared, reloaded and walked with back and
// forward. Pure: parse the router's raw search object, clean it for
// navigation, and turn it into rpc.search.items / facets input.
//
//   validateSearch: parseItemsSearch            (route)
//   toSearchFilters(search) / toSearchInput(search)
//   navigate({ search: (s) => patchSearch(s, { type: id }) })

import { isValidIsoDate } from 'shared/src/iso-date'
import {
	ITEM_SORTS,
	ITEM_STATUSES,
	type ItemSort,
	type ItemStatus,
} from 'shared/src/items/constants'
import type { AttributeFilter, SearchFilters, SearchItemsInput } from 'shared/src/items/inputs'
import { flag, id, listOf, oneOf } from '~/lib/search-params'

export const ITEM_VIEWS = ['grid', 'list'] as const
export type ItemView = (typeof ITEM_VIEWS)[number]

/** An owner filter as a URL token: "household", "user:<id>" or "group:<id>". */
export type OwnerToken = string

export type ItemsSearch = {
	q?: string
	type?: string
	owner?: OwnerToken[]
	loc?: string
	status?: ItemStatus[]
	tag?: string[]
	mine?: boolean
	gone?: boolean
	low?: boolean
	/** Warranty ends within the next 30 days (packages/shared/src/warranty.ts). */
	warranty?: boolean
	/** Neither a location nor a container ("noch nicht weggeräumt"). Wins over `loc`. */
	unplaced?: boolean
	/** Price range in euros (inclusive); the server only matches prices the caller may see. */
	pmin?: number
	pmax?: number
	sort?: ItemSort
	view?: ItemView
	/** Attribute filters of the chosen type (ignored without `type`). */
	attr?: AttributeFilter[]
}

const ownerTokenParam = (raw: unknown) =>
	typeof raw === 'string' && /^(household|(user|group):[^\s:]{1,64})$/.test(raw) ? raw : undefined

/** Euros in the URL: 12, "12.5" or "12,50"; rounded to cents, 0..1e10. */
function euros(raw: unknown): number | undefined {
	const n = typeof raw === 'string' ? Number(raw.trim().replace(',', '.')) : raw
	if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e10) return undefined
	return Math.round(n * 100) / 100
}

const filterValue = (v: unknown) =>
	(typeof v === 'string' && v.length <= 200) ||
	(typeof v === 'number' && Number.isFinite(v)) ||
	typeof v === 'boolean'
const filterBound = (v: unknown) =>
	(typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && isValidIsoDate(v))

/** Same rules as the server's attributeFilterInput (shared/src/items/inputs.ts), which this must not import: it builds ArkType schemas. */
function attributeFilter(raw: unknown): AttributeFilter | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
	const { key, values, min, max } = raw as Record<string, unknown>
	if (typeof key !== 'string' || !/^[a-z][a-z0-9_]{0,47}$/.test(key)) return undefined
	const out: AttributeFilter = { key }
	if (values !== undefined) {
		if (!Array.isArray(values) || values.length > 50 || !values.every(filterValue))
			return undefined
		out.values = values
	}
	for (const [name, bound] of [
		['min', min],
		['max', max],
	] as const) {
		if (bound === undefined) continue
		if (!filterBound(bound)) return undefined
		out[name] = bound as number | string
	}
	return out
}

const nonEmpty = <T>(list: T[]) => (list.length ? list : undefined)

/** Every key of ItemsSearch (the type checks that none is missing), unset. */
const UNSET: Record<keyof ItemsSearch, undefined> = {
	q: undefined,
	type: undefined,
	owner: undefined,
	loc: undefined,
	status: undefined,
	tag: undefined,
	mine: undefined,
	gone: undefined,
	low: undefined,
	warranty: undefined,
	unplaced: undefined,
	pmin: undefined,
	pmax: undefined,
	sort: undefined,
	view: undefined,
	attr: undefined,
}

/**
 * The router's raw search object -> ItemsSearch. Never throws: unknown keys
 * and invalid values are dropped, so an old or hand-edited link still opens.
 * The router lays the result over the raw object (`{ ...raw, ...parsed }`), so a
 * dropped key must be present as undefined, or its raw value (`?status=lent`) would
 * come through and reach the server.
 */
export function parseItemsSearch(raw: Record<string, unknown>): ItemsSearch {
	const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 200) : undefined
	const type = id(raw.type)
	const out: ItemsSearch = {
		q: q || undefined,
		type,
		owner: nonEmpty(listOf(raw.owner, 50, ownerTokenParam)),
		loc: id(raw.loc),
		status: nonEmpty(listOf(raw.status, ITEM_STATUSES.length, (v) => oneOf(ITEM_STATUSES, v))),
		tag: nonEmpty(listOf(raw.tag, 20, id)),
		mine: flag(raw.mine),
		gone: flag(raw.gone),
		low: flag(raw.low),
		warranty: flag(raw.warranty),
		unplaced: flag(raw.unplaced),
		pmin: euros(raw.pmin),
		pmax: euros(raw.pmax),
		sort: oneOf(ITEM_SORTS, raw.sort),
		view: oneOf(ITEM_VIEWS, raw.view),
		attr: type ? nonEmpty(listOf(raw.attr, 20, attributeFilter)) : undefined,
	}
	return { ...UNSET, ...cleanSearch(out) }
}

/** Removes empty and default values (keeps URLs short and comparable). */
export function cleanSearch(s: ItemsSearch): ItemsSearch {
	const out: ItemsSearch = {}
	if (s.q?.trim()) out.q = s.q.trim()
	if (s.type) out.type = s.type
	if (s.owner?.length) out.owner = s.owner
	if (s.unplaced) out.unplaced = true
	else if (s.loc) out.loc = s.loc
	if (s.status?.length) out.status = s.status
	if (s.tag?.length) out.tag = s.tag
	if (s.mine) out.mine = true
	if (s.gone && !s.status?.length) out.gone = true
	if (s.low) out.low = true
	if (s.warranty) out.warranty = true
	if (s.pmin !== undefined) out.pmin = s.pmin
	if (s.pmax !== undefined) out.pmax = s.pmax
	if (s.sort && s.sort !== defaultSort(s)) out.sort = s.sort
	if (s.view && s.view !== 'grid') out.view = s.view
	const attr = s.type ? s.attr?.filter(isActiveAttributeFilter) : undefined
	if (attr?.length) out.attr = attr
	return out
}

/** Relevance while searching, otherwise alphabetical. */
export const defaultSort = (s: Pick<ItemsSearch, 'q'>): ItemSort =>
	s.q?.trim() ? 'relevance' : 'name_asc'

export function isActiveAttributeFilter(f: AttributeFilter): boolean {
	return (f.values?.length ?? 0) > 0 || f.min !== undefined || f.max !== undefined
}

/**
 * Applies a patch and cleans the result. Changing the type drops attribute
 * filters (they belong to the old type); `undefined` clears a key.
 */
export function patchSearch(s: ItemsSearch, patch: Partial<ItemsSearch>): ItemsSearch {
	const next: ItemsSearch = { ...s, ...patch }
	if ('type' in patch && patch.type !== s.type && !('attr' in patch)) next.attr = undefined
	return cleanSearch(next)
}

/** Sets (or, with an inactive filter, removes) the filter for one attribute key. */
export function setAttributeFilter(s: ItemsSearch, f: AttributeFilter): ItemsSearch {
	const rest = (s.attr ?? []).filter((x) => x.key !== f.key)
	return cleanSearch({ ...s, attr: isActiveAttributeFilter(f) ? [...rest, f] : rest })
}

export function parseOwnerToken(
	t: OwnerToken,
): { ownerKind: 'household' } | { ownerKind: 'user' | 'group'; ownerId: string } | null {
	if (t === 'household') return { ownerKind: 'household' }
	const i = t.indexOf(':')
	const kind = t.slice(0, i)
	const ownerId = t.slice(i + 1)
	if ((kind === 'user' || kind === 'group') && ownerId) return { ownerKind: kind, ownerId }
	return null
}

export const ownerToken = (o: { kind: 'household' | 'user' | 'group'; id: string | null }) =>
	o.kind === 'household' ? 'household' : `${o.kind}:${o.id}`

/** Filters for rpc.search.facets and the list (no sort, cursor or view). */
export function toSearchFilters(s: ItemsSearch): SearchFilters {
	const f: SearchFilters = {}
	if (s.q) f.q = s.q
	if (s.type) f.typeId = s.type
	const owners = (s.owner ?? []).map(parseOwnerToken).filter((o) => o !== null)
	if (owners.length) f.owners = owners
	if (s.mine) f.mine = true
	if (s.unplaced) f.unplaced = true
	else if (s.loc) f.locationId = s.loc
	if (s.pmin !== undefined) f.priceMin = Math.round(s.pmin * 100)
	if (s.pmax !== undefined) f.priceMax = Math.round(s.pmax * 100)
	if (s.status?.length) f.statuses = s.status
	else if (s.gone) f.includeGone = true
	if (s.tag?.length) f.tagIds = s.tag
	if (s.low) f.lowStock = true
	if (s.warranty) f.warrantyEnding = true
	const attr = s.type ? (s.attr ?? []).filter(isActiveAttributeFilter) : []
	if (attr.length) f.attributes = attr
	return f
}

export function toSearchInput(s: ItemsSearch): SearchItemsInput {
	return { ...toSearchFilters(s), sort: s.sort ?? defaultSort(s) }
}

/** Number of active filters besides the search text, sort and view (for the "Filter (3)" button). */
export function activeFilterCount(s: ItemsSearch): number {
	return (
		(s.type ? 1 : 0) +
		(s.owner?.length ?? 0) +
		(s.loc || s.unplaced ? 1 : 0) +
		(s.pmin !== undefined || s.pmax !== undefined ? 1 : 0) +
		(s.status?.length ?? 0) +
		(s.tag?.length ?? 0) +
		(s.mine ? 1 : 0) +
		(s.gone ? 1 : 0) +
		(s.low ? 1 : 0) +
		(s.warranty ? 1 : 0) +
		(s.type ? (s.attr ?? []).filter(isActiveAttributeFilter).length : 0)
	)
}
